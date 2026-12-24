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

        res.json({
            id: roadmap.id,
            userId: roadmap.user_id,
            roadmapJson: roadmap.roadmap_json,
            roadmapText: roadmap.roadmap_text,
            version: roadmap.version,
            createdAt: roadmap.created_at
        })
    } catch (error) {
        console.log("Error fetching roadmap:", error);
        res.status(500).json({error: "Failed to fetch data"});
    }
})