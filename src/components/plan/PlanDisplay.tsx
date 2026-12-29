import { useState } from "react";
import { BookOpen, Info } from "lucide-react";
import type { DaySchedule, Task } from "../../types";
import { Card } from "../ui/Card";
import { taskKey } from "../../lib/progress";

interface TaskRowProps {
    task: Task;
    dayIndex: number;
    taskIndex: number;
    completed: boolean;
    pending: boolean;
    readOnly: boolean;
    onToggle: (dayIndex: number, taskIndex: number, completed: boolean) => void;
}

function TaskRow({
    task,
    dayIndex,
    taskIndex,
    completed,
    pending,
    readOnly,
    onToggle,
}: TaskRowProps) {
    return (
        <tr className="border-b border-border last:border-0">
            <td className="py-3 pr-3 w-8 align-top">
                <input
                    type="checkbox"
                    checked={completed}
                    disabled={pending || readOnly}
                    onChange={(event) => {
                        if (!readOnly) onToggle(dayIndex, taskIndex, event.target.checked);
                    }}
                    aria-label={
                        readOnly
                            ? completed
                                ? `"${task.title}" was done in this version`
                                : `"${task.title}" was not done in this version`
                            : completed
                            ? `Mark "${task.title}" as not done`
                            : `Mark "${task.title}" as done`
                    }
                    className={`mt-1 w-4 h-4 accent-[var(--color-accent)] ${
                        readOnly
                            ? "cursor-default"
                            : "cursor-pointer disabled:cursor-wait"
                    }`}
                />
            </td>

            <td className="py-3 pr-4">
                <div className="flex items-start gap-3">
                    <span className="text-xs text-muted w-5 pt-0.5">
                        {taskIndex + 1}.
                    </span>

                    <div>
                        <p
                            className={`font-medium ${
                                completed ? "line-through text-muted" : ""
                            }`}
                        >
                            {task.title}
                        </p>

                        {task.notes && (
                            <p className="text-xs text-muted mt-0.5 flex items-center gap-1">
                                <Info className="w-3 h-3" />
                                {task.notes}
                            </p>
                        )}
                    </div>
                </div>
            </td>

            <td className="py-3 px-4 text-center">
                <span className="text-accent">
                    {task.type}
                </span>
            </td>

            <td className="py-3 px-4 text-center whitespace-nowrap">
                {task.duration}
            </td>

            <td className="py-3 px-4 text-center">
                <span
                    className={`px-2 py-1 rounded-lg text-xs font-medium
                    ${
                        task.difficulty === "hard"
                            ? "bg-red-500/10 text-red-400"
                            : task.difficulty === "medium"
                            ? "bg-yellow-500/10 text-yellow-400"
                            : "bg-green-500/10 text-green-400"
                    }`}
                >
                    {task.difficulty}
                </span>
            </td>

            <td className="py-3 px-4 text-center text-muted">
                {task.resource}
            </td>
        </tr>
    );
}

interface DayCardProps {
    schedule: DaySchedule;
    dayIndex: number;
    completedTasks: Set<string>;
    pendingKeys: Set<string>;
    readOnly: boolean;
    onToggle: (dayIndex: number, taskIndex: number, completed: boolean) => void;
}

function DayCard({
    schedule,
    dayIndex,
    completedTasks,
    pendingKeys,
    readOnly,
    onToggle,
}: DayCardProps) {
    const totalTasks = schedule.tasks.length;
    const doneTasks = schedule.tasks.filter((_, taskIndex) =>
        completedTasks.has(taskKey(dayIndex, taskIndex)),
    ).length;
    const percent =
        totalTasks === 0 ? 0 : Math.round((doneTasks / totalTasks) * 100);

    return (
        <Card variant="bordered" className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 mb-2">
                <div>
                    <h3 className="font-semibold text-lg">{schedule.day}</h3>
                    <p className="text-sm text-accent">{schedule.focus}</p>
                </div>
                <div className="flex items-center gap-2 text-sm text-muted">
                    <BookOpen className="w-4 h-4" />
                    <span>
                        {doneTasks} / {totalTasks} tasks
                    </span>
                </div>
            </div>

            <div
                className="h-1.5 w-full rounded-full bg-border overflow-hidden mb-4"
                role="progressbar"
                aria-label={`${schedule.day} progress`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={percent}
            >
                <div
                    className="h-full rounded-full bg-accent transition-all"
                    style={{ width: `${percent}%` }}
                />
            </div>

            <div className="overflow-x-auto -mx-6 px-6">
                <table className="w-full text-sm">
                    <thead>
                        <tr className="text-muted text-xs uppercase tracking-wider">
                            <th className="w-8 py-2 pr-3">
                                <span className="sr-only">Done</span>
                            </th>
                            <th className="text-left py-2 pr-4 font-medium">Task</th>
                            <th className="py-2 px-4 font-medium">Type</th>
                            <th className="py-2 px-4 font-medium">Duration</th>
                            <th className="py-2 px-4 font-medium">Difficulty</th>
                            <th className="py-2 px-4 font-medium">Resource</th>
                        </tr>
                    </thead>

                    <tbody>
                        {schedule.tasks.map((task, taskIndex) => (
                            <TaskRow
                                key={`${schedule.day}-task-${taskIndex}`}
                                task={task}
                                dayIndex={dayIndex}
                                taskIndex={taskIndex}
                                completed={completedTasks.has(
                                    taskKey(dayIndex, taskIndex),
                                )}
                                pending={pendingKeys.has(
                                    taskKey(dayIndex, taskIndex),
                                )}
                                readOnly={readOnly}
                                onToggle={onToggle}
                            />
                        ))}
                    </tbody>
                </table>
            </div>
        </Card>
    );
}

interface PlanDisplayProps {
    weeklySchedule: DaySchedule[];
    completedTasks?: Set<string>;
    onToggleTask?: (
        dayIndex: number,
        taskIndex: number,
        completed: boolean,
    ) => Promise<void>;
}

const noop = () => {};

export function PlanDisplay({
    weeklySchedule,
    completedTasks,
    onToggleTask,
}: PlanDisplayProps) {
    const [pendingKeys, setPendingKeys] = useState<Set<string>>(
        () => new Set(),
    );

    // Without a toggle handler the plan is read-only: checkboxes show the
    // saved progress for that version and cannot be changed.
    const readOnly = !onToggleTask;
    const doneTasks = completedTasks ?? new Set<string>();

    async function handleToggle(
        dayIndex: number,
        taskIndex: number,
        completed: boolean,
    ) {
        if (!onToggleTask) return;

        const key = taskKey(dayIndex, taskIndex);
        setPendingKeys((prev) => new Set(prev).add(key));
        try {
            await onToggleTask(dayIndex, taskIndex, completed);
        } finally {
            setPendingKeys((prev) => {
                const next = new Set(prev);
                next.delete(key);
                return next;
            });
        }
    }

    return (
        <div className="space-y-6 mb-8">
            {weeklySchedule.map((schedule, dayIndex) => (
                <DayCard
                    key={dayIndex}
                    schedule={schedule}
                    dayIndex={dayIndex}
                    completedTasks={doneTasks}
                    pendingKeys={pendingKeys}
                    readOnly={readOnly}
                    onToggle={onToggleTask ? handleToggle : noop}
                />
            ))}
        </div>
    );
}
