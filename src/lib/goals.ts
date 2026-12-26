import type { SavedProfile, UserProfile } from "../types";

export const goalOptions = [
    { value: "sde_intern", label: "SDE Internship" },
    { value: "on_campus", label: "On-Campus Placements" },
    { value: "product_based", label: "Product-Based Companies" },
    { value: "frontend_dev", label: "Frontend Developer" },
    { value: "backend_dev", label: "Backend Developer" },
    { value: "fullstack_dev", label: "Full Stack Developer" },
    { value: "off_campus", label: "Off-Campus Preparation" },
    { value: "maang", label: "MAANG Preparation" },
    { value: "dsa_mastery", label: "DSA Mastery" },
];

export const experienceOptions = [
    { value: "beginner", label: "Beginner" },
    { value: "intermediate", label: "Intermediate" },
    { value: "advanced", label: "Advanced" },
];

export const dayOptions = [
    { value: "3", label: "3 days/week" },
    { value: "5", label: "5 days/week" },
    { value: "7", label: "Every day" },
];

export const sessionOption = [
    { value: "1", label: "1 hour/day" },
    { value: "2", label: "2 hours/day" },
    { value: "4", label: "4+ hours/day" },
];

export const focusOptions = [
    { value: "dsa", label: "DSA" },
    { value: "web_dev", label: "Web Development" },
    { value: "aptitude", label: "Aptitude" },
    { value: "cs_fundamentals", label: "CS Fundamentals" },
    { value: "interview_prep", label: "Interview Preparation" },
];

export const learningOptions = [
    { value: "balanced", label: "Balanced Learning" },
    { value: "hands_on", label: "Project-Based Learning" },
    { value: "theory_first", label: "Theory First" },
    { value: "practice_heavy", label: "Practice Heavy" },
];

/** Form values are all strings, as HTML selects and inputs give them. */
export type GoalFormValues = {
    targetRole: string;
    codingLevel: string;
    studyDays: string;
    hoursPerDay: string;
    focusArea: string;
    weakTopics: string;
    learningStyle: string;
};

export const DEFAULT_GOAL_VALUES: GoalFormValues = {
    targetRole: "sde_intern",
    codingLevel: "beginner",
    studyDays: "5",
    hoursPerDay: "2",
    focusArea: "dsa",
    weakTopics: "",
    learningStyle: "balanced",
};

export function goalValuesFromSavedProfile(
    profile: SavedProfile,
): GoalFormValues {
    return {
        targetRole: profile.targetRole,
        codingLevel: profile.codingLevel,
        studyDays: String(profile.studyDays),
        hoursPerDay: String(profile.hoursPerDay),
        focusArea: profile.focusArea,
        weakTopics: profile.weakTopics ?? "",
        learningStyle: profile.learningStyle,
    };
}

export function goalValuesToProfile(
    values: GoalFormValues,
): Omit<UserProfile, "userId" | "updatedAt"> {
    return {
        targetRole: values.targetRole as UserProfile["targetRole"],
        codingLevel: values.codingLevel as UserProfile["codingLevel"],
        studyDays: parseInt(values.studyDays, 10),
        hoursPerDay: parseInt(values.hoursPerDay, 10),
        focusArea: values.focusArea as UserProfile["focusArea"],
        weakTopics: values.weakTopics.trim() || undefined,
        learningStyle: values.learningStyle as UserProfile["learningStyle"],
    };
}
