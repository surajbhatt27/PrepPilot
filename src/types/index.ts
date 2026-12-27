export interface User{
    id: string;
    email: string;
    createdAt: Date;
}

export interface UserProfile {
    userId: string;

    targetRole:
        | "sde_intern"
        | "on_campus"
        | "product_based"
        | "frontend_dev"
        | "backend_dev"
        | "fullstack_dev"
        | "off_campus"
        | "maang"
        | "dsa_mastery";

    codingLevel:
        | "beginner"
        | "intermediate"
        | "advanced";

    studyDays: number;

    hoursPerDay: number;

    focusArea:
        | "dsa"
        | "web_dev"
        | "aptitude"
        | "cs_fundamentals"
        | "interview_prep";

    weakTopics?: string;

    learningStyle:
        | "balanced"
        | "hands_on"
        | "theory_first"
        | "practice_heavy";

    updatedAt: string;
}

/** Shape returned by GET /api/profile. */
export type SavedProfile = Omit<UserProfile, "userId" | "weakTopics"> & {
    weakTopics?: string | null;
};

export interface PlanOverview {
    targetRole: string;
    studyFrequency: string;
    learningStyle: string;
    focusArea: string;
    notes: string;
}

export interface Task {
    title: string;
    type: string;
    duration: string;
    difficulty: "easy" | "medium" | "hard";
    resource?: string;
    notes?: string;
}

export interface DaySchedule {
    day: string;
    focus: string;
    tasks: Task[];
}

export interface PrepPlan {
    id: string;
    userId: string;
    overview: PlanOverview;
    weeklySchedule: DaySchedule[];
    strategy: string;
    version: number;
    createdAt: string;
}

/** One finished task, saved for a specific plan version. */
export interface CompletedTask {
    dayIndex: number;
    taskIndex: number;
    completedAt: string;
}

/** Shape returned by GET /api/roadmap/current. */
export interface CurrentPlanResponse {
    id: string;
    userId: string;
    roadmapJson: {
        overview: PlanOverview;
        weeklySchedule: DaySchedule[];
        strategy: string;
    };
    roadmapText: string;
    version: number;
    createdAt: string;
    completedTasks: CompletedTask[];
}

/** Shape returned by POST /api/roadmap/generate. */
export interface GeneratePlanResponse {
    status: "pending";
    step: string;
}

/** Shape returned by GET /api/roadmap/generate/status. */
export type GeneratePlanStatus =
    | { status: "idle" }
    | { status: "pending"; step: string }
    | { status: "done" }
    | { status: "failed"; error: string };

/** One saved plan version in the history list. */
export interface PlanVersion {
    id: string;
    version: number;
    createdAt: string;
}

/** Shape returned by GET /api/roadmap/versions. */
export interface PlanVersionsResponse {
    versions: PlanVersion[];
}
