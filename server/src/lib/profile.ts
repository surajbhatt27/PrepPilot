import type { user_profiles } from "../../generated/prisma/client";
import type { UserProfile } from "../../types";

/**
 * The database stores the profile in snake_case (see prisma/schema.prisma) while
 * the rest of the server speaks camelCase.
 *
 * This is the only place the two shapes meet. Keeping the conversion here means
 * a future column rename breaks the compiler instead of silently feeding the
 * wrong values to the AI prompt.
 */
export function toUserProfile(row: user_profiles): UserProfile {
    return {
        targetRole: row.target_role,
        codingLevel: row.coding_level,
        studyDays: row.study_days,
        hoursPerDay: row.hours_per_day,
        focusArea: row.focus_area,
        weakTopics: row.weak_topics,
        learningStyle: row.learning_style,
    };
}
