import { RedirectToSignIn, SignedIn } from "@neondatabase/neon-js/auth/react";
import { useAuth } from "../context/AuthContext"
import { Card } from "../components/ui/Card";
import { useState } from "react";
import { Button } from "../components/ui/Button";
import { Spinner } from "../components/ui/Spinner";
import { ArrowRight, Loader2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { GoalFields } from "../components/profile/GoalFields";
import {
    DEFAULT_GOAL_VALUES,
    goalValuesToProfile,
    type GoalFormValues,
} from "../lib/goals";

export default function Onboarding() {
    const {user, isLoading, saveProfile, generatePlan} = useAuth();
    const [formData, setFormData] = useState<GoalFormValues>(DEFAULT_GOAL_VALUES);
    const [isGenerating, setIsGenerating] = useState(false)
    const [generatingStep, setGeneratingStep] = useState<string | null>(null)
    const [error, setError] = useState<string | null>(null)
    const navigate = useNavigate()

    function updateForm(field: keyof GoalFormValues, value: string) {
        setFormData((prev) => ({...prev, [field]: value}));
    }

    async function handleQuestionnaire(e: React.SubmitEvent) {
        e.preventDefault()
        setError(null)

            try {
                await saveProfile(goalValuesToProfile(formData));
                setIsGenerating(true)
                setGeneratingStep(null)
                await generatePlan(setGeneratingStep)
                navigate("/profile")
            } catch (error) {
                setError(error instanceof Error ? error.message: "Failed to save profile");
            } finally {
                setIsGenerating(false)
                setGeneratingStep(null)
            }
    }

    // Wait for the session to resolve before redirecting, otherwise a
    // signed-in user who refreshes /onboarding gets sent to the sign-in page.
    if(isLoading) {
        return <Spinner label="Loading..." className="min-h-screen pt-24" />;
    }

    if(!user) {
        return <RedirectToSignIn />;
    }
    return (
        <SignedIn>
            <div className="min-h-screen pt-24 pb-12 px-6">
                <div className="max-w-xl mx-auto">
                    {error && (
                        <div className="mb-6 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">
                            {error}
                        </div>
                    )}

                    {/* progress Indicator */}

                    {/* Step 1: Quetionnaire */}
                    {!isGenerating ? <Card variant="bordered">
                        <h1 className="text-2xl font-bold mb-2">Let's Build Your Prep Roadmap</h1>
                        <p className="text-muted mb-6">
                            Answer a few questions to generate your personalized placement preparation plan
                        </p>
                        <form onSubmit={handleQuestionnaire} className="space-y-5">
                            <GoalFields values={formData} onChange={updateForm} />

                            <div className="flex gap-3 pt-2">
                                <Button type="submit" className="flex-1 gap-2">
                                    Create My Prep Plan <ArrowRight className="w-4 h-4"/>
                                </Button>
                            </div>
                        </form>
                    </Card>: (
                        <Card className="text-center py-16" variant="bordered">
                            <Loader2 className="w-12 h-12 text-accent mx-auto mb-6 animate-spin"/>
                            <h1 className="text-2xl font-bold mb-2">Creating your roadmap</h1>
                            <p className="text-muted" role="status">
                                {generatingStep ?? "Our AI is building your personalized preparation roadmap"}
                            </p>
                        </Card>
                    )}

                    {/* Step 2: Generating */}
                </div>
            </div>
        </SignedIn>
    )
}
