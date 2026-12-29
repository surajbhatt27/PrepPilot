import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import {
    ArrowLeft,
    Calendar,
    History as HistoryIcon,
    Loader2,
    RefreshCcw,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Spinner } from "../components/ui/Spinner";
import { PlanDisplay } from "../components/plan/PlanDisplay";
import { countTasks, taskKey } from "../lib/progress";
import { ApiError } from "../lib/api";
import type { CurrentPlanResponse, PlanVersion } from "../types";

function formatDate(dateString: string) {
    return new Date(dateString).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    });
}

function describeError(error: unknown, fallback: string) {
    return error instanceof ApiError ? error.message : fallback;
}

interface VersionsState {
    attempt: number;
    versions: PlanVersion[] | null; // null while the first load runs
    error: string | null;
}

interface SelectedPlanState {
    attempt: number;
    version: number;
    plan: CurrentPlanResponse | null;
    error: string | null;
}

function VersionPlan({
    plan,
    isCurrent,
}: {
    plan: CurrentPlanResponse;
    isCurrent: boolean;
}) {
    const { weeklySchedule } = plan.roadmapJson;
    const completedTasks = new Set(
        (plan.completedTasks ?? []).map((task) =>
            taskKey(task.dayIndex, task.taskIndex),
        ),
    );
    const totalTasks = countTasks(weeklySchedule);
    const doneTasks = weeklySchedule.reduce(
        (total, day, dayIndex) =>
            total +
            day.tasks.filter((_, taskIndex) =>
                completedTasks.has(taskKey(dayIndex, taskIndex)),
            ).length,
        0,
    );
    const progressPercent =
        totalTasks === 0 ? 0 : Math.round((doneTasks / totalTasks) * 100);

    return (
        <div>
            <div className="flex flex-wrap items-center gap-3 mb-1">
                <h2 className="text-2xl font-bold">Version {plan.version}</h2>
                <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        isCurrent
                            ? "bg-accent/15 text-accent"
                            : "border border-border text-muted"
                    }`}
                >
                    {isCurrent ? "Current version" : "Read-only"}
                </span>
            </div>
            <p className="text-muted text-sm mb-6">
                Created {formatDate(plan.createdAt)}
            </p>

            <Card variant="bordered" className="mb-6">
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 mb-3">
                    <h3 className="font-semibold text-lg">
                        Progress in this version
                    </h3>
                    <span className="text-sm text-muted">
                        {doneTasks} of {totalTasks} tasks done ({progressPercent}%)
                    </span>
                </div>
                <div
                    className="h-2 w-full rounded-full bg-border overflow-hidden"
                    role="progressbar"
                    aria-label={`Version ${plan.version} progress`}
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

            <Card variant="bordered" className="mb-6">
                <h3 className="font-semibold text-lg mb-2">Roadmap Notes</h3>
                <p className="text-muted text-sm leading-relaxed">
                    {plan.roadmapJson.overview.notes}
                </p>
            </Card>

            <h3 className="font-semibold text-xl mb-4">Weekly Schedule</h3>
            <PlanDisplay
                weeklySchedule={weeklySchedule}
                completedTasks={completedTasks}
            />

            <Card variant="bordered" className="mb-8">
                <h3 className="font-semibold text-lg mb-2">
                    Preparation Strategy
                </h3>
                <p className="text-muted text-sm leading-relaxed">
                    {plan.roadmapJson.strategy}
                </p>
            </Card>
        </div>
    );
}

export default function History() {
    const { user, isLoading, roadmap, listPlanVersions, getPlanVersion } =
        useAuth();
    const [versionsState, setVersionsState] = useState<VersionsState>({
        attempt: 0,
        versions: null,
        error: null,
    });
    const [listAttempt, setListAttempt] = useState(0);
    const [selectedVersion, setSelectedVersion] = useState<number | null>(null);
    const [planState, setPlanState] = useState<SelectedPlanState | null>(null);
    const [planAttempt, setPlanAttempt] = useState(0);

    // Load the version list, then select the current version (or keep the one
    // the user already picked).
    useEffect(() => {
        if (!user || !roadmap) return;

        let cancelled = false;

        (async () => {
            try {
                const versions = await listPlanVersions();
                if (cancelled) return;

                setVersionsState({ attempt: listAttempt, versions, error: null });
                setSelectedVersion((previous) => {
                    if (
                        previous !== null &&
                        versions.some((v) => v.version === previous)
                    ) {
                        return previous;
                    }
                    const current = versions.find(
                        (v) => v.version === roadmap.version,
                    );
                    return current?.version ?? versions[0]?.version ?? null;
                });
            } catch (error) {
                if (cancelled) return;
                setVersionsState({
                    attempt: listAttempt,
                    versions: [],
                    error: describeError(
                        error,
                        "Could not load your plan history. Check your connection and try again.",
                    ),
                });
            }
        })();

        return () => {
            cancelled = true;
        };
    }, [user, roadmap, listPlanVersions, listAttempt]);

    // Load the plan for the selected version.
    useEffect(() => {
        if (selectedVersion === null) return;

        let cancelled = false;

        (async () => {
            try {
                const plan = await getPlanVersion(selectedVersion);
                if (!cancelled) {
                    setPlanState({
                        attempt: planAttempt,
                        version: selectedVersion,
                        plan,
                        error: null,
                    });
                }
            } catch (error) {
                if (!cancelled) {
                    setPlanState({
                        attempt: planAttempt,
                        version: selectedVersion,
                        plan: null,
                        error: describeError(
                            error,
                            "Could not load this plan version. Check your connection and try again.",
                        ),
                    });
                }
            }
        })();

        return () => {
            cancelled = true;
        };
    }, [selectedVersion, getPlanVersion, planAttempt]);

    if (isLoading) {
        return (
            <Spinner
                label="Loading your plan history..."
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

    const versionsLoading =
        versionsState.attempt !== listAttempt || versionsState.versions === null;
    const versions = versionsState.versions ?? [];
    const listError =
        versionsState.attempt === listAttempt ? versionsState.error : null;

    const planLoading =
        selectedVersion !== null &&
        (planState?.version !== selectedVersion ||
            planState?.attempt !== planAttempt);
    const activePlan =
        !planLoading && planState?.version === selectedVersion
            ? planState
            : null;

    return (
        <div className="min-h-screen pt-24 pb-12 px-6">
            <div className="max-w-5xl mx-auto">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
                    <div>
                        <h1 className="text-2xl sm:text-3xl font-bold mb-1">Plan History</h1>
                        <p className="text-muted">
                            Open an old version to compare it with your current
                            plan. Old versions are read-only.
                        </p>
                    </div>

                    <Link to="/profile">
                        <Button variant="secondary" className="gap-2">
                            <ArrowLeft className="w-4 h-4" />
                            Current Plan
                        </Button>
                    </Link>
                </div>

                <div className="grid md:grid-cols-[240px_1fr] gap-6 items-start">
                    <aside aria-label="Plan versions">
                        <h2 className="flex items-center gap-2 font-semibold text-sm uppercase tracking-wider text-muted mb-3">
                            <HistoryIcon className="w-4 h-4" />
                            Versions
                        </h2>

                        {versionsLoading ? (
                            <p className="flex items-center gap-2 text-sm text-muted">
                                <Loader2 className="w-4 h-4 animate-spin" />
                                Loading versions...
                            </p>
                        ) : listError ? (
                            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">
                                <p>{listError}</p>
                                <button
                                    type="button"
                                    onClick={() => setListAttempt((n) => n + 1)}
                                    className="mt-2 inline-flex items-center gap-1 font-medium underline cursor-pointer"
                                >
                                    <RefreshCcw className="w-3 h-3" />
                                    Try again
                                </button>
                            </div>
                        ) : versions.length === 0 ? (
                            <p className="text-sm text-muted">
                                No plans saved yet.
                            </p>
                        ) : (
                            <ul className="space-y-2">
                                {versions.map((version) => {
                                    const isCurrent =
                                        version.version === roadmap.version;
                                    const isSelected =
                                        version.version === selectedVersion;

                                    return (
                                        <li key={version.id}>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setSelectedVersion(
                                                        version.version,
                                                    )
                                                }
                                                aria-current={
                                                    isSelected
                                                        ? "true"
                                                        : undefined
                                                }
                                                className={`w-full rounded-xl border px-4 py-3 text-left transition-colors cursor-pointer ${
                                                    isSelected
                                                        ? "border-accent bg-accent/10"
                                                        : "border-border bg-card hover:border-accent/50"
                                                }`}
                                            >
                                                <span className="flex items-center justify-between gap-2">
                                                    <span className="font-medium">
                                                        Version {version.version}
                                                    </span>
                                                    {isCurrent && (
                                                        <span className="rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-medium text-accent">
                                                            Current
                                                        </span>
                                                    )}
                                                </span>
                                                <span className="mt-1 flex items-center gap-1.5 text-xs text-muted">
                                                    <Calendar className="w-3 h-3" />
                                                    {formatDate(
                                                        version.createdAt,
                                                    )}
                                                </span>
                                            </button>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </aside>

                    <section
                        aria-live="polite"
                        aria-label="Selected plan version"
                    >
                        {selectedVersion === null ? (
                            <Card variant="bordered">
                                <p className="text-muted text-sm">
                                    Pick a version to view its plan.
                                </p>
                            </Card>
                        ) : planLoading ? (
                            <Spinner
                                label={`Loading version ${selectedVersion}...`}
                            />
                        ) : activePlan?.error || !activePlan?.plan ? (
                            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">
                                <p>
                                    {activePlan?.error ??
                                        "Could not load this plan version."}
                                </p>
                                <button
                                    type="button"
                                    onClick={() => setPlanAttempt((n) => n + 1)}
                                    className="mt-2 inline-flex items-center gap-1 font-medium underline cursor-pointer"
                                >
                                    <RefreshCcw className="w-3 h-3" />
                                    Try again
                                </button>
                            </div>
                        ) : (
                            <VersionPlan
                                plan={activePlan.plan}
                                isCurrent={
                                    activePlan.plan.version === roadmap.version
                                }
                            />
                        )}
                    </section>
                </div>
            </div>
        </div>
    );
}
