import type { DaySchedule } from "../types";

/** Key used to look up a task's progress in the completed set. */
export function taskKey(dayIndex: number, taskIndex: number): string {
    return `${dayIndex}:${taskIndex}`;
}

/** Total number of tasks in a plan. */
export function countTasks(weeklySchedule: DaySchedule[]): number {
    return weeklySchedule.reduce((total, day) => total + day.tasks.length, 0);
}
