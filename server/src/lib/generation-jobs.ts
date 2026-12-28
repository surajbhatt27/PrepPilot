import { prisma } from "./prisma";
import { generatePrepPlan, type PlanData } from "./ai";
import type { UserProfile } from "../../types";

type GenerationStatus =
    | { status: "idle" }
    | { status: "pending"; step: string }
    | { status: "done" }
    | { status: "failed"; error: string };

/** User-facing message for a failed job. */
const GENERATION_FAILED_MESSAGE =
    "Failed to generate Preparation plan. Please try again.";

/** Keep a finished job for a while so a late poll can still read its state. */
const FINISHED_JOB_TTL_MS = 15 * 60 * 1000;

interface GenerationJob {
    status: "pending" | "done" | "failed";
    step: string;
    finishedAt?: number;
}

// Jobs live in server memory: one per user at a time. A restart stops a
// pending job (no plan is saved), and a finished job is dropped after the TTL.
const jobs = new Map<string, GenerationJob>();

/** Step text and state of the user's latest job, or "idle" if there is none. */
export function getGenerationStatus(userId: string): GenerationStatus {
    const now = Date.now();

    for (const [key, job] of jobs) {
        if (job.finishedAt !== undefined && now - job.finishedAt > FINISHED_JOB_TTL_MS) {
            jobs.delete(key);
        }
    }

    const job = jobs.get(userId);

    if (!job) {
        return { status: "idle" };
    }

    if (job.status === "pending") {
        return { status: "pending", step: job.step };
    }

    if (job.status === "done") {
        return { status: "done" };
    }

    return { status: "failed", error: GENERATION_FAILED_MESSAGE };
}

/**
 * Start a background generation for the user and return its current step.
 * If a job for the user is already running, that job is kept.
 */
export function startGeneration(userId: string, profile: UserProfile): string {
    const existing = jobs.get(userId);

    if (existing?.status === "pending") {
        return existing.step;
    }

    const job: GenerationJob = {
        status: "pending",
        step: "Starting plan generation",
    };
    jobs.set(userId, job);

    // Errors are caught inside runGeneration, so this promise never rejects.
    void runGeneration(userId, profile, job);

    return job.step;
}

/**
 * Pick the next version and insert the plan in one transaction. The advisory
 * lock serialises writes per user, so two parallel saves cannot both read the
 * same latest version and store it twice.
 */
export async function savePlanVersion(userId: string, roadmapJson: PlanData): Promise<void> {
    const roadmapText = JSON.stringify(roadmapJson, null, 2);

    await prisma.$transaction(async (tx) => {
        // $executeRaw does not deserialize rows, so the void return type is fine.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('prep_plans'), hashtext(${userId}))`;

        const latestPlan = await tx.prep_plans.findFirst({
            where: { user_id: userId },
            orderBy: { version: "desc" },
            select: { version: true },
        });

        const nextVersion = latestPlan ? latestPlan.version + 1 : 1;

        await tx.prep_plans.create({
            data: {
                user_id: userId,
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                roadmap_json: roadmapJson as any,
                roadmap_text: roadmapText,
                version: nextVersion,
            },
        });
    }, {
        // Neon may be asleep when the write starts, so allow more than
        // the default 2s to open the transaction, and more than the
        // default 5s to finish it.
        maxWait: 15_000,
        timeout: 20_000,
    });
}

async function runGeneration(
    userId: string,
    profile: UserProfile,
    job: GenerationJob,
): Promise<void> {
    try {
        const roadmapJson = await generatePrepPlan(profile, (step) => {
            job.step = step;
        });

        job.step = "Saving your plan";
        await savePlanVersion(userId, roadmapJson);

        job.status = "done";
        job.finishedAt = Date.now();
    } catch (error) {
        console.error("AI generation failed:", error);
        job.status = "failed";
        job.finishedAt = Date.now();
    }
}
