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
import { useState } from "react";

export default function Profile() {
    const { user, isLoading, roadmap, generatePlan } = useAuth();
    const [isRegenerating, setIsRegenerating] = useState(false);
    const [regenerateError, setRegenerateError] = useState<string | null>(
        null,
    );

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

                {/* Plan notes */}
                <Card variant="bordered" className="mb-8">
                    <h2 className="font-semibold text-lg mb-2">Roadmap Notes</h2>
                    <p className="text-muted text-sm leading-relaxed">
                        {roadmap.overview.notes}
                    </p>
                </Card>

                {/* Weekly Schedule */}
                <h2 className="font-semibold text-xl mb-4">Weekly Schedule</h2>
                <PlanDisplay weeklySchedule={roadmap.weeklySchedule} />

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