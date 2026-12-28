/* eslint-disable @typescript-eslint/no-explicit-any */
import OpenAI from "openai";
import dotenv from "dotenv";
import { PrepPlan, Task, UserProfile } from "../../types";

dotenv.config();

/**
 * Models tried in order when a call fails or times out. Free OpenRouter
 * models are often busy or retired, so keep more than one. Override with
 * OPEN_ROUTER_MODELS (comma separated), or set OPEN_ROUTER_MODEL to pick the
 * first choice while keeping the defaults as fallback.
 */
const DEFAULT_MODELS = [
    "recursive/flint-v1.1:free",
    "nvidia/nemotron-3.5-lightning:free",
    "openrouter/free",
    "google/gemma-4-31b-it:free",
];

/**
 * Per-model limit. The working free model took up to about 285s (4m45s) in
 * live tests, so 6 minutes leaves roughly 75s of headroom for it to finish.
 */
const DEFAULT_REQUEST_TIMEOUT_MS = 6 * 60 * 1000;

/** Limit for all models together. Also caps a running model's time left. */
const DEFAULT_TOTAL_TIMEOUT_MS = 10 * 60 * 1000;

/** Wait before the one retry after a "too many requests" answer. */
const RATE_LIMIT_RETRY_DELAY_MS = 3_000;

function delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

/** True when the model refused the call because it is rate limited. */
function isRateLimitError(error: unknown): boolean {
    if ((error as { status?: unknown } | null)?.status === 429) {
        return true;
    }

    const message = error instanceof Error ? error.message : String(error);
    return /rate.?limit|too many requests|\b429\b/i.test(message);
}

function getModelsToTry(): string[] {
    const list = process.env.OPEN_ROUTER_MODELS?.split(",")
        .map((model) => model.trim())
        .filter(Boolean);

    if (list && list.length > 0) {
        return list;
    }

    const preferred = process.env.OPEN_ROUTER_MODEL?.trim();

    if (preferred) {
        return [preferred, ...DEFAULT_MODELS.filter((model) => model !== preferred)];
    }

    return DEFAULT_MODELS;
}

function getTimeoutMs(envName: string, fallback: number): number {
    const value = Number(process.env[envName]);
    return Number.isFinite(value) && value > 0 ? value : fallback;
}

export async function generatePrepPlan(
    profile: UserProfile,
    onStep?: (step: string) => void,
): Promise<Omit<PrepPlan, "id" | "userId" | "version" | "createdAt">> {

    onStep?.("Reading your goals");

    const normalizedProfile: UserProfile = {
        targetRole: profile.targetRole || "sde_intern",
        codingLevel: profile.codingLevel || "beginner",
        studyDays: profile.studyDays || 5,
        hoursPerDay: profile.hoursPerDay || 2,
        focusArea: profile.focusArea || "dsa",
        weakTopics: profile.weakTopics || null,
        learningStyle: profile.learningStyle || "balanced",
    };

    const apiKey = process.env.OPEN_ROUTER_KEY;

    if (!apiKey) {
        throw new Error("OPEN_ROUTER_KEY is not set in environment variables");
    }

    const openai = new OpenAI({
        apiKey,
        baseURL: "https://openrouter.ai/api/v1",
        defaultHeaders: {
        "HTTP-Referer": process.env.BASE_URL || "http://localhost:3001",
        "X-Title": "PrepPilot AI Planner",
        },
        // Retries are handled by the fallback loop below.
        maxRetries: 0,
    });

    const prompt = buildPrompt(normalizedProfile);
    const models = getModelsToTry();
    const timeoutMs = getTimeoutMs("OPEN_ROUTER_TIMEOUT_MS", DEFAULT_REQUEST_TIMEOUT_MS);
    const totalTimeoutMs = getTimeoutMs("OPEN_ROUTER_TOTAL_TIMEOUT_MS", DEFAULT_TOTAL_TIMEOUT_MS);
    const deadline = Date.now() + totalTimeoutMs;
    const failedModels: string[] = [];

    for (let index = 0; index < models.length; index++) {
        const model = models[index];

        // Two tries per model: the first call, plus one retry after a short
        // wait when the model is rate limited.
        for (let attempt = 1; attempt <= 2; attempt++) {
            const remainingMs = deadline - Date.now();

            if (remainingMs <= 0) {
                break;
            }

            // Never give one model more time than is left in the overall limit.
            const attemptTimeoutMs = Math.min(timeoutMs, remainingMs);
            const startedAt = Date.now();

            onStep?.(
                attempt === 1
                    ? `Asking the AI model (option ${index + 1} of ${models.length})`
                    : "The model is busy. Trying again in a few seconds",
            );

            try {
                const completion = await openai.chat.completions.create(
                    {
                        model,
                        messages: [
                            {
                                role: "system",
                                content:
                                    "You are an expert placement preparation mentor and career coach. Respond ONLY with valid minified JSON. Do not include markdown, explanations, backticks, or extra text.",
                            },
                            {
                                role: "user",
                                content: prompt,
                            },
                        ],
                        temperature: 0.3,
                        response_format: {
                            type: "json_object",
                        },
                    },
                    { timeout: attemptTimeoutMs },
                );

                const content = completion.choices[0]?.message?.content;

                if (!content) {
                    throw new Error("No content in AI response");
                }

                onStep?.("Checking the plan");
                return parsePlan(content, normalizedProfile);
            } catch (error) {
                const reason = error instanceof Error ? error.message : String(error);
                const elapsedMs = Date.now() - startedAt;

                if (
                    attempt === 1 &&
                    isRateLimitError(error) &&
                    deadline - Date.now() > RATE_LIMIT_RETRY_DELAY_MS
                ) {
                    console.error(
                        `[AI] Model ${model} was rate limited after ${elapsedMs}ms. Retrying once.`,
                    );
                    await delay(RATE_LIMIT_RETRY_DELAY_MS);
                    continue;
                }

                failedModels.push(`${model}: ${reason}`);
                console.error(
                    `[AI] Model ${model} failed after ${elapsedMs}ms: ${reason}`,
                );
                break;
            }
        }

        if (deadline - Date.now() <= 0) {
            failedModels.push(
                `time limit reached; not tried: ${models.slice(index).join(", ")}`,
            );
            break;
        }
    }

    throw new Error(`All AI models failed. ${failedModels.join(" | ")}`);
}

/** Parse the model text into a plan and check it before it reaches the database. */
export function parsePlan(content: string, profile: UserProfile): PlanData {
    let planData: unknown;

    try {
        const cleanedContent = content
            .replaceAll("\n", " ")
            .replaceAll("\r", " ")
            .replaceAll("\t", " ")
            .trim();

        planData = JSON.parse(cleanedContent);
    } catch (error) {
        throw new Error("Invalid JSON returned from AI", {
            cause: error,
        });
    }

    return formatPlanResponse(planData, profile);
}

const DIFFICULTIES = new Set(["easy", "medium", "hard"]);

function asString(value: unknown, fallback: string): string {
    return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function asOptionalString(value: unknown): string | undefined {
    return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

export type PlanData = Omit<PrepPlan, "id" | "userId" | "version" | "createdAt">;

function formatPlanResponse(
    aiResponse: any,
    profile: UserProfile,
    ): PlanData {
    if (!aiResponse || typeof aiResponse !== "object" || Array.isArray(aiResponse)) {
        throw new Error("AI response is not a JSON object");
    }

    if (!Array.isArray(aiResponse.weeklySchedule)) {
        throw new Error("AI response is missing a weeklySchedule array");
    }

    const overview =
        aiResponse.overview && typeof aiResponse.overview === "object" && !Array.isArray(aiResponse.overview)
            ? aiResponse.overview
            : {};

    const plan: PlanData = {
        overview: {
            targetRole: asString(
                overview.targetRole,
                `Preparation for ${profile.targetRole}`,
            ),

            studyFrequency: asString(
                overview.studyFrequency,
                `${profile.studyDays} days per week`,
            ),

            learningStyle: asString(overview.learningStyle, profile.learningStyle),

            focusArea: asString(overview.focusArea, profile.focusArea),

            notes: asString(
                overview.notes,
                "Stay consistent and revise regularly.",
            ),
        },

        weeklySchedule: aiResponse.weeklySchedule.map((day: any, dayIndex: number) => {
            if (!day || typeof day !== "object" || Array.isArray(day)) {
                throw new Error(`AI plan day ${dayIndex + 1} is not an object`);
            }

            if (!Array.isArray(day.tasks)) {
                throw new Error(`AI plan day ${dayIndex + 1} has no tasks array`);
            }

            return {
                day: asString(day.day, `Day ${dayIndex + 1}`),

                focus: asString(day.focus, "Placement Preparation"),

                tasks: day.tasks.map((task: any, taskIndex: number) => {
                    if (!task || typeof task !== "object" || Array.isArray(task)) {
                        throw new Error(
                            `AI plan day ${dayIndex + 1} task ${taskIndex + 1} is not an object`,
                        );
                    }

                    const difficulty =
                        typeof task.difficulty === "string"
                            ? task.difficulty.trim().toLowerCase()
                            : "";

                    if (!DIFFICULTIES.has(difficulty)) {
                        throw new Error(
                            `AI plan day ${dayIndex + 1} task ${taskIndex + 1} has invalid difficulty`,
                        );
                    }

                    return {
                        title: asString(task.title, "Study Task"),

                        type: asString(task.type, "DSA"),

                        duration: asString(task.duration, "1 hour"),

                        difficulty: difficulty as Task["difficulty"],

                        resource: asOptionalString(task.resource),

                        notes: asOptionalString(task.notes),
                    };
                }),
            };
        }),

        strategy: asString(
            aiResponse.strategy,
            "Practice consistently, revise weak topics weekly, and track progress regularly.",
        ),
    };

    validatePlan(plan);

    return plan;
}

/**
 * Reject a plan that does not match the shape the app stores and displays.
 * A bad plan must never reach the database.
 */
export function validatePlan(plan: PlanData): void {
    const overviewFields: (keyof PlanData["overview"])[] = [
        "targetRole",
        "studyFrequency",
        "learningStyle",
        "focusArea",
        "notes",
    ];

    for (const field of overviewFields) {
        if (typeof plan.overview[field] !== "string" || !plan.overview[field].trim()) {
            throw new Error(`AI plan has invalid overview.${field}`);
        }
    }

    if (plan.weeklySchedule.length === 0) {
        throw new Error("AI plan has an empty weeklySchedule");
    }

    plan.weeklySchedule.forEach((day, dayIndex) => {
        if (!day.day.trim() || !day.focus.trim()) {
            throw new Error(`AI plan day ${dayIndex + 1} is missing a name or focus`);
        }

        if (day.tasks.length === 0) {
            throw new Error(`AI plan day ${dayIndex + 1} has no tasks`);
        }

        day.tasks.forEach((task, taskIndex) => {
            if (!task.title.trim() || !task.type.trim() || !task.duration.trim()) {
                throw new Error(
                    `AI plan day ${dayIndex + 1} task ${taskIndex + 1} is missing required fields`,
                );
            }

            if (!DIFFICULTIES.has(task.difficulty)) {
                throw new Error(
                    `AI plan day ${dayIndex + 1} task ${taskIndex + 1} has invalid difficulty`,
                );
            }
        });
    });

    if (!plan.strategy.trim()) {
        throw new Error("AI plan is missing a strategy");
    }
}

function buildPrompt(profile: UserProfile): string {
    const goalMap: Record<string, string> = {
        sde_intern: "to get an SDE internship",
        on_campus: "to prepare for on-campus placements",
        product_based: "to crack product-based companies",
        frontend_dev: "to become a frontend developer",
        backend_dev: "to become a backend developer",
        fullstack_dev: "to become a full stack developer",
        off_campus: "to prepare for off-campus opportunities",
        maang: "to prepare for MAANG-level companies",
        dsa_mastery: "to master Data Structures and Algorithms",
    };

    const levelMap: Record<string, string> = {
        beginner: "beginner level",
        intermediate: "intermediate level",
        advanced: "advanced level",
    };

    const focusMap: Record<string, string> = {
        dsa: "Data Structures and Algorithms",
        web_dev: "Web Development",
        aptitude: "Aptitude Preparation",
        cs_fundamentals: "Computer Science Fundamentals",
        interview_prep: "Interview Preparation",
    };

    const learningStyleMap: Record<string, string> = {
        balanced: "balanced learning",
        hands_on: "project-based learning",
        theory_first: "theory-first learning",
        practice_heavy: "practice-heavy learning",
    };

    return `Create a personalized placement preparation roadmap for a student.

        Target Goal:
        ${goalMap[profile.targetRole] || profile.targetRole}

        Coding Level:
        ${levelMap[profile.codingLevel] || profile.codingLevel}

        Study Schedule:
        ${profile.studyDays} days per week
        ${profile.hoursPerDay} hours per day

        Primary Focus Area:
        ${focusMap[profile.focusArea] || profile.focusArea}

        Preferred Learning Style:
        ${learningStyleMap[profile.learningStyle] || profile.learningStyle}

        Weak Topics:
        ${profile.weakTopics || "None specified"}

        Generate the response in this exact JSON structure:

        {
        "overview": {
            "targetRole": "goal summary",
            "studyFrequency": "X days per week",
            "learningStyle": "preferred learning style",
            "focusArea": "main focus area",
            "notes": "2-3 sentences of roadmap advice"
        },

        "weeklySchedule": [
            {
            "day": "Monday",
            "focus": "DSA Fundamentals",
            "tasks": [
                {
                "title": "Solve Array Problems",
                "type": "DSA",
                "duration": "1.5 hours",
                "difficulty": "easy",
                "resource": "LeetCode",
                "notes": "Focus on brute force and optimal approaches"
                }
            ]
            }
        ],

        "strategy": "2-3 sentences explaining long-term progression strategy"
        }

        Requirements:
        - Create exactly ${profile.studyDays} study days
        - Tasks should fit within ${profile.hoursPerDay} hours/day
        - Include DSA, development, aptitude, CS fundamentals, or interview prep where relevant
        - Difficulty should be easy, medium, or hard
        - Include useful learning resources when appropriate
        - Prioritize weak topics if mentioned
        - Make the roadmap realistic and progressive
        - Match the user's coding level
        - Keep the plan practical and placement-focused

        Return ONLY the JSON object.
`;
}
