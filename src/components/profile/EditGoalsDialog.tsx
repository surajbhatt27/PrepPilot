import { useEffect, useState } from "react";
import { Loader2, RefreshCcw, X } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { ApiError } from "../../lib/api";
import { Button } from "../ui/Button";
import {
    goalValuesFromSavedProfile,
    goalValuesToProfile,
    type GoalFormValues,
} from "../../lib/goals";
import { GoalFields } from "./GoalFields";

export function EditGoalsDialog({
    onClose,
    onSaved,
}: {
    onClose: () => void;
    onSaved: () => void;
}) {
    const { getProfile, saveProfile } = useAuth();
    const [attempt, setAttempt] = useState(0);
    const [values, setValues] = useState<GoalFormValues | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [isSaving, setIsSaving] = useState(false);
    const [saveError, setSaveError] = useState<string | null>(null);

    // Load the saved answers each time the dialog opens or the user retries.
    useEffect(() => {
        let cancelled = false;

        (async () => {
            try {
                const profile = await getProfile();
                if (cancelled) return;

                setValues(goalValuesFromSavedProfile(profile));
            } catch (error) {
                if (cancelled) return;

                setLoadError(
                    error instanceof ApiError
                        ? error.message
                        : "Could not load your saved goals. Check your connection and try again.",
                );
            }
        })();

        return () => {
            cancelled = true;
        };
    }, [getProfile, attempt]);

    useEffect(() => {
        function handleKeyDown(event: KeyboardEvent) {
            if (event.key === "Escape") onClose();
        }

        document.addEventListener("keydown", handleKeyDown);
        return () => document.removeEventListener("keydown", handleKeyDown);
    }, [onClose]);

    function retry() {
        setLoadError(null);
        setAttempt((n) => n + 1);
    }

    async function handleSave(event: React.FormEvent) {
        event.preventDefault();
        if (!values) return;

        setSaveError(null);
        setIsSaving(true);

        try {
            await saveProfile(goalValuesToProfile(values));
            onSaved();
        } catch (error) {
            setSaveError(
                error instanceof ApiError
                    ? error.message
                    : "Could not save your goals. Check your connection and try again.",
            );
        } finally {
            setIsSaving(false);
        }
    }

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
            onClick={(event) => {
                if (event.target === event.currentTarget) onClose();
            }}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="edit-goals-title"
                tabIndex={-1}
                className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-border bg-card p-6 shadow-xl outline-none"
            >
                <div className="flex items-start justify-between gap-4 mb-2">
                    <h2 id="edit-goals-title" className="text-2xl font-bold">
                        Edit goals
                    </h2>
                    <button
                        type="button"
                        onClick={onClose}
                        autoFocus
                        aria-label="Close edit goals"
                        className="rounded-lg p-1 text-muted hover:text-foreground hover:bg-border/50 cursor-pointer"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>
                <p className="text-muted text-sm mb-6">
                    Change your goal, level, or study time. Your current plan
                    stays the same until you regenerate it.
                </p>

                {values ? (
                    <form onSubmit={handleSave} className="space-y-5">
                        {saveError && (
                            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">
                                {saveError}
                            </div>
                        )}
                        <GoalFields
                            values={values}
                            onChange={(field, value) =>
                                setValues((prev) =>
                                    prev ? { ...prev, [field]: value } : prev,
                                )
                            }
                        />
                        <div className="flex flex-col-reverse sm:flex-row gap-3 pt-2">
                            <Button
                                type="button"
                                variant="secondary"
                                className="sm:flex-1"
                                onClick={onClose}
                                disabled={isSaving}
                            >
                                Cancel
                            </Button>
                            <Button
                                type="submit"
                                className="sm:flex-1 gap-2"
                                disabled={isSaving}
                            >
                                {isSaving && (
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                )}
                                Save goals
                            </Button>
                        </div>
                    </form>
                ) : loadError ? (
                    <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">
                        <p>{loadError}</p>
                        <button
                            type="button"
                            onClick={retry}
                            className="mt-2 inline-flex items-center gap-1 font-medium underline cursor-pointer"
                        >
                            <RefreshCcw className="w-3 h-3" />
                            Try again
                        </button>
                    </div>
                ) : (
                    <div className="flex items-center justify-center gap-2 py-12 text-muted">
                        <Loader2 className="w-5 h-5 animate-spin" />
                        Loading your saved goals...
                    </div>
                )}
            </div>
        </div>
    );
}
