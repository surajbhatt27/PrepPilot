import { describe, expect, it } from "vitest";
import { parsePlan, validatePlan } from "../src/lib/ai";
import type { UserProfile } from "../types";
import { samplePlan } from "./helpers";

const profile: UserProfile = {
    targetRole: "sde_intern",
    codingLevel: "beginner",
    studyDays: 5,
    hoursPerDay: 2,
    focusArea: "dsa",
    weakTopics: null,
    learningStyle: "balanced",
};

function aiPlan() {
    return {
        overview: {
            targetRole: "SDE internship",
            studyFrequency: "5 days per week",
            learningStyle: "balanced",
            focusArea: "dsa",
            notes: "Stay consistent.",
        },
        weeklySchedule: [
            {
                day: "Monday",
                focus: "DSA",
                tasks: [
                    {
                        title: "Arrays",
                        type: "DSA",
                        duration: "1 hour",
                        difficulty: "Easy",
                    },
                ],
            },
        ],
        strategy: "Practice daily.",
    };
}

describe("parsePlan", () => {
    it("rejects text that is not JSON", () => {
        expect(() => parsePlan("not json", profile)).toThrow("Invalid JSON returned from AI");
    });

    it("rejects a JSON array", () => {
        expect(() => parsePlan(JSON.stringify([aiPlan()]), profile)).toThrow(
            "AI response is not a JSON object",
        );
    });

    it("rejects a plan without a weeklySchedule array", () => {
        const plan: Record<string, unknown> = aiPlan();
        delete plan.weeklySchedule;

        expect(() => parsePlan(JSON.stringify(plan), profile)).toThrow(
            "AI response is missing a weeklySchedule array",
        );
    });

    it("rejects a plan with an empty weeklySchedule", () => {
        const plan = { ...aiPlan(), weeklySchedule: [] };

        expect(() => parsePlan(JSON.stringify(plan), profile)).toThrow(
            "AI plan has an empty weeklySchedule",
        );
    });

    it("rejects a day without a tasks array", () => {
        const plan = aiPlan();
        delete (plan.weeklySchedule[0] as { tasks?: unknown }).tasks;

        expect(() => parsePlan(JSON.stringify(plan), profile)).toThrow(
            "AI plan day 1 has no tasks array",
        );
    });

    it("rejects a day with no tasks", () => {
        const plan = aiPlan();
        plan.weeklySchedule[0].tasks = [];

        expect(() => parsePlan(JSON.stringify(plan), profile)).toThrow(
            "AI plan day 1 has no tasks",
        );
    });

    it("rejects a task that is not an object", () => {
        const plan = aiPlan();
        (plan.weeklySchedule[0].tasks as unknown[]) = ["not a task"];

        expect(() => parsePlan(JSON.stringify(plan), profile)).toThrow(
            "AI plan day 1 task 1 is not an object",
        );
    });

    it("rejects a task with an unknown difficulty", () => {
        const plan = aiPlan();
        plan.weeklySchedule[0].tasks[0].difficulty = "extreme";

        expect(() => parsePlan(JSON.stringify(plan), profile)).toThrow(
            "AI plan day 1 task 1 has invalid difficulty",
        );
    });

    it("accepts a valid plan and normalizes the difficulty", () => {
        const plan = parsePlan(JSON.stringify(aiPlan()), profile);

        expect(plan.weeklySchedule[0].tasks[0].difficulty).toBe("easy");
        expect(plan.overview.targetRole).toBe("SDE internship");
        expect(plan.strategy).toBe("Practice daily.");
    });
});

describe("validatePlan", () => {
    it("rejects a blank overview field", () => {
        const plan = structuredClone(samplePlan);
        plan.overview.notes = "   ";

        expect(() => validatePlan(plan)).toThrow("AI plan has invalid overview.notes");
    });

    it("rejects a day without a name or focus", () => {
        const plan = structuredClone(samplePlan);
        plan.weeklySchedule[0].focus = "";

        expect(() => validatePlan(plan)).toThrow("AI plan day 1 is missing a name or focus");
    });

    it("rejects a task that is missing a required field", () => {
        const plan = structuredClone(samplePlan);
        plan.weeklySchedule[0].tasks[0].duration = " ";

        expect(() => validatePlan(plan)).toThrow(
            "AI plan day 1 task 1 is missing required fields",
        );
    });

    it("rejects a blank strategy", () => {
        const plan = structuredClone(samplePlan);
        plan.strategy = "";

        expect(() => validatePlan(plan)).toThrow("AI plan is missing a strategy");
    });

    it("accepts a valid plan", () => {
        expect(() => validatePlan(samplePlan)).not.toThrow();
    });
});
