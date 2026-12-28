import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { randomUUID } from "node:crypto";
import { TEST_AUTH_URL, samplePlan, signToken, testJwk } from "./helpers";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

// Point the server at the test database before Prisma loads.
if (testDatabaseUrl) {
    process.env.DATABASE_URL = testDatabaseUrl;
}
process.env.NEON_AUTH_BASE_URL = TEST_AUTH_URL;

vi.mock("../src/lib/ai", () => ({ generatePrepPlan: vi.fn() }));

const realFetch = globalThis.fetch.bind(globalThis);

type JsonBody = Record<string, unknown>;

describe.skipIf(!testDatabaseUrl)("API", () => {
    let server: Server;
    let baseUrl: string;
    let prisma: typeof import("../src/lib/prisma").prisma;
    let savePlanVersion: typeof import("../src/lib/generation-jobs").savePlanVersion;
    const createdUsers: string[] = [];

    function newUser(): string {
        const userId = randomUUID();
        createdUsers.push(userId);
        return userId;
    }

    async function api(
        path: string,
        token: string | null,
        init: RequestInit = {},
    ): Promise<{ status: number; body: JsonBody }> {
        const headers: Record<string, string> = { "content-type": "application/json" };
        if (token) {
            headers.authorization = `Bearer ${token}`;
        }
        const response = await fetch(`${baseUrl}${path}`, { ...init, headers });
        const body = ((await response.json().catch(() => null)) ?? {}) as JsonBody;
        return { status: response.status, body };
    }

    async function waitForStatus(token: string, status: string): Promise<void> {
        for (let attempt = 0; attempt < 150; attempt++) {
            const result = await api("/api/roadmap/generate/status", token);
            if (result.status === 200 && result.body.status === status) {
                return;
            }
            await new Promise((resolve) => setTimeout(resolve, 20));
        }
        throw new Error(`Generation status did not become ${status}`);
    }

    async function seedProfile(userId: string): Promise<void> {
        await prisma.user_profiles.create({
            data: {
                user_id: userId,
                target_role: "sde_intern",
                coding_level: "beginner",
                study_days: 5,
                hours_per_day: 2,
                focus_area: "dsa",
                weak_topics: null,
                learning_style: "balanced",
            },
        });
    }

    beforeAll(async () => {
        vi.stubGlobal("fetch", (input: string | URL | Request, init?: RequestInit) => {
            const url =
                typeof input === "string"
                    ? input
                    : input instanceof URL
                      ? input.href
                      : input.url;

            if (url.endsWith("/.well-known/jwks.json")) {
                return Promise.resolve(Response.json({ keys: [testJwk] }));
            }

            return realFetch(input, init);
        });

        ({ prisma } = await import("../src/lib/prisma"));
        ({ savePlanVersion } = await import("../src/lib/generation-jobs"));
        const { profileRouter } = await import("../src/routes/profile");
        const { roadmapRouter } = await import("../src/routes/roadmap");
        const { generatePrepPlan } = await import("../src/lib/ai");

        vi.mocked(generatePrepPlan).mockImplementation(async (_profile, onStep) => {
            onStep?.("Asking the AI model (option 1 of 1)");
            await new Promise((resolve) => setTimeout(resolve, 300));
            return samplePlan;
        });

        const app = express();
        app.use(express.json());
        app.use("/api/profile", profileRouter);
        app.use("/api/roadmap", roadmapRouter);

        server = createServer(app);
        await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
        const address = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${address.port}`;
    });

    afterAll(async () => {
        vi.unstubAllGlobals();

        if (server) {
            await new Promise<void>((resolve) => server.close(() => resolve()));
        }

        if (prisma && createdUsers.length > 0) {
            const plans = await prisma.prep_plans.findMany({
                where: { user_id: { in: createdUsers } },
                select: { id: true },
            });
            await prisma.task_progress.deleteMany({
                where: { plan_id: { in: plans.map((plan) => plan.id) } },
            });
            await prisma.prep_plans.deleteMany({ where: { user_id: { in: createdUsers } } });
            await prisma.user_profiles.deleteMany({ where: { user_id: { in: createdUsers } } });
            await prisma.$disconnect();
        }
    });

    it("rejects bad profile values and saves good ones", async () => {
        const userId = newUser();
        const token = signToken(userId);
        const valid = {
            targetRole: "sde_intern",
            codingLevel: "beginner",
            studyDays: 5,
            hoursPerDay: 2,
            focusArea: "dsa",
            learningStyle: "balanced",
        };
        const badCases: [Record<string, unknown>, string][] = [
            [{ ...valid, targetRole: "astronaut" }, "Invalid targetRole"],
            [{ ...valid, codingLevel: "expert" }, "Invalid codingLevel"],
            [{ ...valid, focusArea: "cooking" }, "Invalid focusArea"],
            [{ ...valid, learningStyle: "fast" }, "Invalid learningStyle"],
            [{ ...valid, studyDays: 0 }, "Missing required fields"],
            [{ ...valid, studyDays: -1 }, "studyDays must be an integer between 1 and 7"],
            [{ ...valid, studyDays: 8 }, "studyDays must be an integer between 1 and 7"],
            [{ ...valid, studyDays: 2.5 }, "studyDays must be an integer between 1 and 7"],
            [{ ...valid, hoursPerDay: 0 }, "Missing required fields"],
            [{ ...valid, hoursPerDay: 25 }, "hoursPerDay must be an integer between 1 and 24"],
            [{ ...valid, targetRole: undefined }, "Missing required fields"],
        ];

        for (const [body, error] of badCases) {
            const result = await api("/api/profile", token, {
                method: "POST",
                body: JSON.stringify(body),
            });
            expect(result.status).toBe(400);
            expect(result.body).toEqual({ error });
        }

        expect(await prisma.user_profiles.findUnique({ where: { user_id: userId } })).toBeNull();

        const saved = await api("/api/profile", token, {
            method: "POST",
            body: JSON.stringify({ ...valid, weakTopics: "  graphs  " }),
        });
        expect(saved.status).toBe(200);
        expect(saved.body).toEqual({ succeed: true });

        const row = await prisma.user_profiles.findUnique({ where: { user_id: userId } });
        expect(row).toMatchObject({
            target_role: "sde_intern",
            coding_level: "beginner",
            study_days: 5,
            hours_per_day: 2,
            focus_area: "dsa",
            weak_topics: "graphs",
            learning_style: "balanced",
        });
    });

    it("saves two parallel generation results as versions N+1 and N+2, with no duplicate", async () => {
        const userId = newUser();
        await savePlanVersion(userId, samplePlan);

        await Promise.all([
            savePlanVersion(userId, samplePlan),
            savePlanVersion(userId, samplePlan),
        ]);

        const rows = await prisma.prep_plans.findMany({
            where: { user_id: userId },
            orderBy: { version: "asc" },
            select: { version: true },
        });
        expect(rows.map((row) => row.version)).toEqual([1, 2, 3]);
    });

    it("keeps one background job for two parallel generate requests", async () => {
        const userId = newUser();
        const token = signToken(userId);
        await seedProfile(userId);
        await savePlanVersion(userId, samplePlan);

        const [first, second] = await Promise.all([
            api("/api/roadmap/generate", token, { method: "POST", body: "{}" }),
            api("/api/roadmap/generate", token, { method: "POST", body: "{}" }),
        ]);

        expect(first.status).toBe(202);
        expect(second.status).toBe(202);
        expect(first.body).toMatchObject({ status: "pending" });
        expect(second.body).toMatchObject({ status: "pending" });

        await waitForStatus(token, "done");

        const rows = await prisma.prep_plans.findMany({
            where: { user_id: userId },
            orderBy: { version: "asc" },
            select: { version: true },
        });
        expect(rows.map((row) => row.version)).toEqual([1, 2]);
    });

    it("stops a user from reading or changing another user's plan", async () => {
        const userA = newUser();
        const userB = newUser();
        const tokenA = signToken(userA);
        const tokenB = signToken(userB);

        await savePlanVersion(userA, samplePlan); // A version 1
        await savePlanVersion(userB, samplePlan); // B version 1
        await savePlanVersion(userB, samplePlan); // B version 2

        const markB = await api("/api/roadmap/current/tasks/0/0", tokenB, { method: "PUT" });
        expect(markB.status).toBe(200);

        // A reads only its own plan and list.
        const current = await api("/api/roadmap/current", tokenA);
        expect(current.status).toBe(200);
        expect(current.body.userId).toBe(userA);
        expect(current.body.version).toBe(1);
        expect(current.body.completedTasks).toEqual([]);

        const versions = await api("/api/roadmap/versions", tokenA);
        expect(versions.status).toBe(200);
        const versionRows = versions.body.versions as { version: number }[];
        expect(versionRows.map((plan) => plan.version)).toEqual([1]);

        // A's version 1 is its own, and B's version 2 is not visible to A.
        const versionOne = await api("/api/roadmap/versions/1", tokenA);
        expect(versionOne.status).toBe(200);
        expect(versionOne.body.userId).toBe(userA);

        const versionTwo = await api("/api/roadmap/versions/2", tokenA);
        expect(versionTwo.status).toBe(404);

        // A's task changes touch only A's plan, not B's saved progress.
        const markA = await api("/api/roadmap/current/tasks/0/0", tokenA, { method: "PUT" });
        expect(markA.status).toBe(200);

        const deleteA = await api("/api/roadmap/current/tasks/0/0", tokenA, {
            method: "DELETE",
        });
        expect(deleteA.status).toBe(200);

        const plansB = await prisma.prep_plans.findMany({
            where: { user_id: userB },
            select: { id: true },
        });
        const progressB = await prisma.task_progress.findMany({
            where: { plan_id: { in: plansB.map((plan) => plan.id) } },
        });
        expect(progressB).toHaveLength(1);
    });
});
