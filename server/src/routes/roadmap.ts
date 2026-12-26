import { Router, type Request, type Response } from "express";
import { prisma } from '../lib/prisma';
import { generatePrepPlan } from "../lib/ai";
import { toUserProfile } from "../lib/profile";
import { getUserId, requireAuth } from "../lib/auth";
import { rateLimit } from "../lib/rate-limit";

export const roadmapRouter = Router();

// Each generation costs a paid AI call, so cap how often one account can
// trigger it. Keyed by the verified user id.
const generateLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    max: 20,
    keyGenerator: (req) => req.auth?.user.id ?? req.ip ?? 'unknown',
    message: 'You have reached the plan generation limit for this hour. Please try again later.',
});

type PlanShape = { weeklySchedule?: { tasks?: unknown[] }[] };

function parseIndex(value: string | string[] | undefined): number | null {
    if (typeof value !== "string" || !/^\d+$/.test(value)) return null;
    const index = Number(value);
    return Number.isSafeInteger(index) ? index : null;
}

function countDayTasks(roadmapJson: unknown): number[] {
    const schedule = (roadmapJson as PlanShape | null)?.weeklySchedule;
    if (!Array.isArray(schedule)) return [];
    return schedule.map((day) => (Array.isArray(day?.tasks) ? day.tasks.length : 0));
}

/** Check the task index against the signed-in user's current plan. */
async function resolveCurrentTask(
    req: Request,
    res: Response,
): Promise<{ planId: string; dayIndex: number; taskIndex: number } | null> {
    const dayIndex = parseIndex(req.params.dayIndex);
    const taskIndex = parseIndex(req.params.taskIndex);

    if (dayIndex === null || taskIndex === null) {
        res.status(400).json({ error: "Task index must be a whole number" });
        return null;
    }

    const userId = getUserId(req);
    const plan = await prisma.prep_plans.findFirst({
        where: { user_id: userId },
        orderBy: { version: 'desc' },
        select: { id: true, roadmap_json: true },
    });

    if (!plan) {
        res.status(404).json({ error: "no roadmap found" });
        return null;
    }

    const tasksInDays = countDayTasks(plan.roadmap_json);

    if (dayIndex >= tasksInDays.length || taskIndex >= tasksInDays[dayIndex]) {
        res.status(400).json({ error: "Task not found in current plan" });
        return null;
    }

    return { planId: plan.id, dayIndex, taskIndex };
}

type PlanRow = {
    id: string;
    user_id: string;
    roadmap_json: unknown;
    roadmap_text: string;
    version: number;
    created_at: Date;
};

/** Send one plan version with its finished tasks, in the shape the UI expects. */
async function sendPlan(res: Response, plan: PlanRow) {
    const completed = await prisma.task_progress.findMany({
        where: { plan_id: plan.id },
        orderBy: [{ day_index: 'asc' }, { task_index: 'asc' }],
    });

    res.json({
        id: plan.id,
        userId: plan.user_id,
        roadmapJson: plan.roadmap_json,
        roadmapText: plan.roadmap_text,
        version: plan.version,
        createdAt: plan.created_at,
        completedTasks: completed.map((row) => ({
            dayIndex: row.day_index,
            taskIndex: row.task_index,
            completedAt: row.completed_at,
        })),
    });
}

roadmapRouter.post('/generate', requireAuth, generateLimiter, async (req: Request, res: Response) => {
    try {
        // The user id comes from the verified session, never from the body.
        const userId = getUserId(req);

        const profileRow = await prisma.user_profiles.findUnique({
            where: {user_id: userId},
        })

        if(!profileRow) {
            return res
                    .status(400)
                    .json({error: "User profile not found. Complete onboarding first."})
        }

        // The DB row is snake_case; convert once, here, so the AI prompt always
        // sees the profile the user actually filled in.
        const profile = toUserProfile(profileRow);

        let roadmapJson;

        try {
            roadmapJson = await generatePrepPlan(profile);
        } catch (error) {
            console.error("AI generation failed:", error);
            return res.status(500).json({
                error: "Failed to generate Preparation plan. Please try again.",
            });
        }

        const roadmapText = JSON.stringify(roadmapJson, null, 2);

        // Pick the next version and insert in one transaction. The advisory
        // lock serialises writes per user, so two parallel generate requests
        // cannot both read the same latest version and store it twice.
        const newPlan = await prisma.$transaction(async (tx) => {
            // $executeRaw does not deserialize rows, so the void return type is fine.
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('prep_plans'), hashtext(${userId}))`;

            const latestPlan = await tx.prep_plans.findFirst({
                where: { user_id: userId },
                orderBy: { version: 'desc' },
                select: { version: true },
            });

            const nextVersion = latestPlan ? latestPlan.version + 1 : 1;

            return tx.prep_plans.create({
                data: {
                    user_id: userId,
                    // eslint-disable-next-line @typescript-eslint/no-explicit-any
                    roadmap_json: roadmapJson as any,
                    roadmap_text: roadmapText,
                    version: nextVersion,
                },
            });
        }, {
            // The AI call can take minutes. Neon may be asleep when the write
            // starts, so allow more than the default 2s to open the transaction.
            maxWait: 15_000,
        })

        res.json({
            id: newPlan.id,
            version: newPlan.version,
            createdAt: newPlan.created_at,
        })
    } catch (error) {
        console.error("Error generating roadmap: ", error);
        res.status(500).json({error: "failed to generate plan"});
    }
})

roadmapRouter.get("/current", requireAuth, async (req: Request, res: Response) => {
    try {
        // The user id comes from the verified session, never from the query string.
        const userId = getUserId(req);

        const roadmap = await prisma.prep_plans.findFirst({
            where: {user_id: userId},
            orderBy: {version: 'desc'},
        })

        if(!roadmap) {
            return res.status(404).json({error: "no roadmap found"});
        }

        await sendPlan(res, roadmap);
    } catch (error) {
        console.log("Error fetching roadmap:", error);
        res.status(500).json({error: "Failed to fetch data"});
    }
})

// List the signed-in user's saved plan versions, newest first.
roadmapRouter.get("/versions", requireAuth, async (req: Request, res: Response) => {
    try {
        const userId = getUserId(req);

        const versions = await prisma.prep_plans.findMany({
            where: { user_id: userId },
            orderBy: { version: 'desc' },
            select: { id: true, version: true, created_at: true },
        });

        res.json({
            versions: versions.map((plan) => ({
                id: plan.id,
                version: plan.version,
                createdAt: plan.created_at,
            })),
        });
    } catch (error) {
        console.log("Error fetching plan versions:", error);
        res.status(500).json({ error: "Failed to fetch plan history" });
    }
});

// One saved plan version. The query is scoped to the signed-in user, so
// another user's version answers 404.
roadmapRouter.get("/versions/:version", requireAuth, async (req: Request, res: Response) => {
    try {
        const version = parseIndex(req.params.version);

        if (version === null || version < 1) {
            return res.status(400).json({ error: "Version must be a positive whole number" });
        }

        const userId = getUserId(req);

        const plan = await prisma.prep_plans.findFirst({
            where: { user_id: userId, version },
        });

        if (!plan) {
            return res.status(404).json({ error: "Plan version not found" });
        }

        await sendPlan(res, plan);
    } catch (error) {
        console.log("Error fetching plan version:", error);
        res.status(500).json({ error: "Failed to fetch plan version" });
    }
});

roadmapRouter.put("/current/tasks/:dayIndex/:taskIndex", requireAuth, async (req: Request, res: Response) => {
    try {
        const target = await resolveCurrentTask(req, res);
        if (!target) return;

        const progress = await prisma.task_progress.upsert({
            where: {
                plan_id_day_index_task_index: {
                    plan_id: target.planId,
                    day_index: target.dayIndex,
                    task_index: target.taskIndex,
                },
            },
            update: {},
            create: {
                plan_id: target.planId,
                day_index: target.dayIndex,
                task_index: target.taskIndex,
            },
        });

        res.json({
            completed: true,
            dayIndex: progress.day_index,
            taskIndex: progress.task_index,
            completedAt: progress.completed_at,
        });
    } catch (error) {
        console.log("Error marking task complete:", error);
        res.status(500).json({ error: "Failed to save progress" });
    }
});

roadmapRouter.delete("/current/tasks/:dayIndex/:taskIndex", requireAuth, async (req: Request, res: Response) => {
    try {
        const target = await resolveCurrentTask(req, res);
        if (!target) return;

        await prisma.task_progress.deleteMany({
            where: {
                plan_id: target.planId,
                day_index: target.dayIndex,
                task_index: target.taskIndex,
            },
        });

        res.json({
            completed: false,
            dayIndex: target.dayIndex,
            taskIndex: target.taskIndex,
        });
    } catch (error) {
        console.log("Error marking task incomplete:", error);
        res.status(500).json({ error: "Failed to save progress" });
    }
});
