import { Router, type Request, type Response } from 'express';
import { prisma } from '../lib/prisma';
import { getUserId, requireAuth } from '../lib/auth';
import { toUserProfile } from '../lib/profile';

export const profileRouter = Router();

const TARGET_ROLES = new Set([
    'sde_intern',
    'on_campus',
    'product_based',
    'frontend_dev',
    'backend_dev',
    'fullstack_dev',
    'off_campus',
    'maang',
    'dsa_mastery',
]);

const CODING_LEVELS = new Set(['beginner', 'intermediate', 'advanced']);

const FOCUS_AREAS = new Set([
    'dsa',
    'web_dev',
    'aptitude',
    'cs_fundamentals',
    'interview_prep',
]);

const LEARNING_STYLES = new Set(['balanced', 'hands_on', 'theory_first', 'practice_heavy']);

// Return the signed-in user's saved onboarding answers, so forms can prefill.
profileRouter.get('/', requireAuth, async (req: Request, res: Response) => {
    try {
        const userId = getUserId(req);

        const profile = await prisma.user_profiles.findUnique({
            where: { user_id: userId },
        });

        if (!profile) {
            return res.status(404).json({ error: 'Profile not found' });
        }

        res.json({
            ...toUserProfile(profile),
            updatedAt: profile.updated_at,
        });
    } catch (error) {
        console.error('Error fetching profile:', error);

        return res.status(500).json({
            error: 'Failed to fetch profile',
        });
    }
});

profileRouter.post('/', requireAuth, async (req: Request, res: Response) => {
    try {
        // The user id comes from the verified session, never from the body.
        const userId = getUserId(req);

        const {
            targetRole,
            codingLevel,
            studyDays,
            hoursPerDay,
            focusArea,
            weakTopics,
            learningStyle,
        } = req.body;

        if (
            !targetRole ||
            !codingLevel ||
            !studyDays ||
            !hoursPerDay ||
            !focusArea ||
            !learningStyle
        ) {
            return res.status(400).json({
                error: 'Missing required fields',
            });
        }

        if (!TARGET_ROLES.has(targetRole)) {
            return res.status(400).json({ error: 'Invalid targetRole' });
        }

        if (!CODING_LEVELS.has(codingLevel)) {
            return res.status(400).json({ error: 'Invalid codingLevel' });
        }

        if (!FOCUS_AREAS.has(focusArea)) {
            return res.status(400).json({ error: 'Invalid focusArea' });
        }

        if (!LEARNING_STYLES.has(learningStyle)) {
            return res.status(400).json({ error: 'Invalid learningStyle' });
        }

        const studyDaysNumber = Number(studyDays);
        const hoursPerDayNumber = Number(hoursPerDay);

        if (!Number.isInteger(studyDaysNumber) || studyDaysNumber < 1 || studyDaysNumber > 7) {
            return res.status(400).json({ error: 'studyDays must be an integer between 1 and 7' });
        }

        if (!Number.isInteger(hoursPerDayNumber) || hoursPerDayNumber < 1 || hoursPerDayNumber > 24) {
            return res.status(400).json({ error: 'hoursPerDay must be an integer between 1 and 24' });
        }

        const weakTopicsValue = typeof weakTopics === 'string' && weakTopics.trim() ? weakTopics.trim() : null;

        await prisma.user_profiles.upsert({
            where: { user_id: userId },
            update: {
                target_role: targetRole,
                coding_level: codingLevel,
                study_days: studyDaysNumber,
                hours_per_day: hoursPerDayNumber,
                focus_area: focusArea,
                weak_topics: weakTopicsValue,
                learning_style: learningStyle,
                updated_at: new Date(),
            },
            create: {
                user_id: userId,
                target_role: targetRole,
                coding_level: codingLevel,
                study_days: studyDaysNumber,
                hours_per_day: hoursPerDayNumber,
                focus_area: focusArea,
                weak_topics: weakTopicsValue,
                learning_style: learningStyle,
            },
        });

        res.json({ succeed: true });
    } catch (error) {
        console.error('Error saving profile:', error);

        return res.status(500).json({
            error: 'Failed to save profile',
        });
    }
});
