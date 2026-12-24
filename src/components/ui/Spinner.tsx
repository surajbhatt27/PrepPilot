import { Loader2 } from "lucide-react";

interface SpinnerProps {
    label?: string;
    className?: string;
}

export function Spinner({
    label = "Loading...",
    className = "",
}: SpinnerProps) {
    return (
        <div
            className={`flex flex-col items-center justify-center py-16 text-center ${className}`}
        >
            <Loader2 className="w-10 h-10 text-accent animate-spin" />
            <p className="text-muted text-sm mt-3">{label}</p>
        </div>
    );
}
