import { lazy, Suspense } from "react";
import { Compass, } from "lucide-react"
import { Link } from "react-router-dom"
import { Button } from "../ui/Button"
import { useAuth } from "../../context/AuthContext";

// The account menu pulls in the auth UI library, so load it on demand.
const UserMenu = lazy(() => import("./UserMenu"));

function Navbar() {
    const { user } = useAuth();
    return (
        <header className="fixed top-0 right-0 left-0 z-50 border-b border-border bg-background/80 backdrop-blur-md">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-2">
                <Link to='/' className="flex items-center gap-2 text-foreground shrink-0 ">
                    <Compass className="w-6 h-6 text-accent" />
                    <span className="font-semibold text-lg">PrepPilot</span>
                </Link>

                <nav>
                    {user ? (
                        <div className="flex items-center gap-1 sm:gap-3">
                            <Link to="/profile">
                                <Button variant="ghost" size="sm" className="px-1.5 sm:px-3">
                                    My Roadmap
                                </Button>
                            </Link>

                            <Link to="/history">
                                <Button variant="ghost" size="sm" className="px-1.5 sm:px-3">
                                    History
                                </Button>
                            </Link>

                            <Suspense
                                fallback={
                                    <span
                                        aria-hidden="true"
                                        className="inline-block w-8 h-8 rounded-full bg-border"
                                    />
                                }
                            >
                                <UserMenu />
                            </Suspense>
                        </div>
                    ) : (
                        <div className="flex items-center gap-1 sm:gap-2">
                            <Link to="/auth/sign-in">
                                <Button variant="ghost" size="sm" className="px-2 sm:px-3">
                                    Sign In
                                </Button>
                            </Link>

                            <Link to="/auth/sign-up">
                                <Button size="sm" className="px-2 sm:px-3">
                                    Sign up
                                </Button>
                            </Link>
                        </div>
                    )}
                </nav>
            </div>
        </header>
    )
}

export default Navbar