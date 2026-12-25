import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { Button } from "../components/ui/Button";
import {
    Calendar,
    BookOpen,
    RefreshCcw,
    Target,
    TrendingUp,
    Loader2,
} from "lucide-react";
import { Card } from "../components/ui/Card";
import { PlanDisplay } from "../components/plan/PlanDisplay";
import { Spinner } from "../components/ui/Spinner";
import { countTasks, taskKey } from "../lib/progress";
import { ApiError } from "../lib/api";
import { useState } from "react";

export default function Profile() {
    const {
        user,
        isLoading,
        roadmap,
        generatePlan,
        completedTasks,
        setTaskCompleted,
    } = useAuth();
    const [isRegenerating, setIsRegenerating] = useState(false);
    const [regenerateError, setRegenerateError] = useState<string | null>(
        null,
    );
    const [progressError, setProgressError] = useState<string | null>(null);

    // Wait for the session to resolve before deciding where to send the user.
    // Without this, a signed-in user refreshing /profile is redirected to
    // /onboarding and then bounced to the sign-in page.
    if (isLoading) {
        return (
            <Spinner
                label="Loading your roadmap..."
                className="min-h-screen pt-24"
            />
        );
    }

    if (!user) {
        return <Navigate to="/auth/sign-in" replace />;
    }

    if (!roadmap) {
        return <Navigate to="/onboarding" replace />;
    }

    const totalTasks = countTasks(roadmap.weeklySchedule);
    const doneTasks = roadmap.weeklySchedule.reduce(
        (total, day, dayIndex) =>
            total +
            day.tasks.filter((_, taskIndex) =>
                completedTasks.has(taskKey(dayIndex, taskIndex)),
            ).length,
        0,
    );
    const progressPercent =
        totalTasks === 0 ? 0 : Math.round((doneTasks / totalTasks) * 100);

    async function handleToggleTask(
        dayIndex: number,
        taskIndex: number,
        completed: boolean,
    ) {
        setProgressError(null);
        try {
            await setTaskCompleted(dayIndex, taskIndex, completed);
        } catch (error) {
            setProgressError(
                error instanceof ApiError
                    ? error.message
                    : "Could not save your progress. Check your connection and try again.",
            );
        }
    }

    function formatDate(dateString: string) {
        return new Date(dateString).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
        });
    }

    return (
        <div className="min-h-screen pt-24 pb-12 px-6">
            <div className="max-w-4xl mx-auto">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
                    <div>
                        <h1 className="text-3xl font-bold mb-1">Your Preparation Plan</h1>
                        <p className="text-muted">
                            Version {roadmap.version} • Created {formatDate(roadmap.createdAt)}
                        </p>
                    </div>

                    <Button
                        variant="secondary"
                        className="gap-2"
                        onClick={async () => {
                            setIsRegenerating(true);
                            setRegenerateError(null);
                            try {
                                await generatePlan();
                            } catch (error) {
                                setRegenerateError(
                                    error instanceof Error
                                        ? error.message
                                        : "Failed to regenerate your plan. Please try again.",
                                );
                            } finally {
                                setIsRegenerating(false);
                            }
                        }}
                        disabled={isRegenerating}
                    >
                        {isRegenerating ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                            <RefreshCcw className="w-4 h-4" />
                        )}
                        Regenerate Plan
                    </Button>
                </div>

                {regenerateError && (
                    <div className="mb-8 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">
                        {regenerateError}
                    </div>
                )}

                {progressError && (
                    <div className="mb-8 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">
                        {progressError}
                    </div>
                )}

                <div className="grid md:grid-cols-4 gap-4 mb-8">
                    <Card variant="bordered" className="flex items-center gap-3">
                        <div className="w-10 h-10 flex items-center justify-center">
                            <Target className="w-5 h-5 text-accent" />
                        </div>
                        <div>
                            <p className="text-xs text-muted">Target Role</p>
                            <p className="font-medium text-sm">{roadmap.overview.targetRole}</p>
                        </div>
                    </Card>
                    <Card variant="bordered" className="flex items-center gap-3">
                        <div className="w-10 h-10 flex items-center justify-center">
                            <Calendar className="w-5 h-5 text-accent" />
                        </div>
                        <div>
                            <p className="text-xs text-muted">Frequency</p>
                            <p className="font-medium text-sm">{roadmap.overview.studyFrequency}</p>
                        </div>
                    </Card>
                    <Card variant="bordered" className="flex items-center gap-3">
                        <div className="w-10 h-10 flex items-center justify-center">
                            <BookOpen className="w-5 h-5 text-accent" />
                        </div>
                        <div>
                            <p className="text-xs text-muted">Split</p>
                            <p className="font-medium text-sm">{roadmap.overview.learningStyle}</p>
                        </div>
                    </Card>
                    <Card variant="bordered" className="flex items-center gap-3">
                        <div className="w-10 h-10 flex items-center justify-center">
                            <TrendingUp className="w-5 h-5 text-accent" />
                        </div>
                        <div>
                            <p className="text-xs text-muted">Version</p>
                            <p className="font-medium text-sm">{roadmap.version}</p>
                        </div>
                    </Card>
                </div>

                <Card variant="bordered" className="mb-8">
                    <div className="flex items-center justify-between gap-4 mb-3">
                        <h2 className="font-semibold text-lg">Your Progress</h2>
                        <span className="text-sm text-muted">
                            {doneTasks} of {totalTasks} tasks done ({progressPercent}%)
                        </span>
                    </div>
                    <div
                        className="h-2 w-full rounded-full bg-border overflow-hidden"
                        role="progressbar"
                        aria-label="Plan progress"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={progressPercent}
                    >
                        <div
                            className="h-full rounded-full bg-accent transition-all"
                            style={{ width: `${progressPercent}%` }}
                        />
                    </div>
                </Card>

                {/* Plan notes */}
                <Card variant="bordered" className="mb-8">
                    <h2 className="font-semibold text-lg mb-2">Roadmap Notes</h2>
                    <p className="text-muted text-sm leading-relaxed">
                        {roadmap.overview.notes}
                    </p>
                </Card>

                {/* Weekly Schedule */}
                <h2 className="font-semibold text-xl mb-4">Weekly Schedule</h2>
                <PlanDisplay
                    weeklySchedule={roadmap.weeklySchedule}
                    completedTasks={completedTasks}
                    onToggleTask={handleToggleTask}
                />

                <Card variant="bordered" className="mb-8">
                    <h2 className="font-semibold text-lg mb-2">Preparation Strategy</h2>
                    <p className="text-muted text-sm leading-relaxed">
                        {roadmap.strategy}
                    </p>
                </Card>
            </div>
        </div>
    );
}