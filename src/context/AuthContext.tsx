/* eslint-disable react-refresh/only-export-components */

import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useRef,
    useState,
    type ReactNode,
} from "react";

import type {
    CurrentPlanResponse,
    PlanVersion,
    PrepPlan,
    SavedProfile,
    User,
    UserProfile,
} from "../types";
import { authClient } from "../lib/auth";
import { api, ApiError } from "../lib/api";
import { taskKey } from "../lib/progress";

interface AuthContextType {
    user: User | null;
    roadmap: PrepPlan | null;
    isLoading: boolean;
    saveProfile: (
        profile: Omit<UserProfile, "userId" | "updatedAt">,
    ) => Promise<void>;
    generatePlan: () => Promise<void>;
    completedTasks: Set<string>;
    setTaskCompleted: (
        dayIndex: number,
        taskIndex: number,
        completed: boolean,
    ) => Promise<void>;
    listPlanVersions: () => Promise<PlanVersion[]>;
    getPlanVersion: (version: number) => Promise<CurrentPlanResponse>;
    getProfile: () => Promise<SavedProfile>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export default function AuthProvider({
    children,
}: {
    children: ReactNode;
}) {
    const [user, setUser] = useState<User | null>(null);
    const [roadmap, setRoadmap] = useState<PrepPlan | null>(null);
    const [completedTasks, setCompletedTasks] = useState<Set<string>>(
        () => new Set(),
    );
    const [isLoading, setIsLoading] = useState(true);

    const refreshPromiseRef = useRef<Promise<void> | null>(null);

    // The token is held in a ref rather than state so `refreshData` stays
    // referentially stable - otherwise the effect below would re-run the
    // session lookup on every token change.
    const sessionTokenRef = useRef<string | null>(null);

    const clearSession = useCallback(() => {
        sessionTokenRef.current = null;
        setUser(null);
        setRoadmap(null);
        setCompletedTasks(new Set());
    }, []);

    // The session token is a JWT that lives for about 15 minutes. Ask Neon
    // Auth for a new one. Returns null when the session itself has ended.
    const fetchNewToken = useCallback(async (): Promise<string | null> => {
        try {
            const result = await authClient.token();
            const token = result?.data?.token ?? null;

            if (token) {
                sessionTokenRef.current = token;
                return token;
            }

            const status = (result?.error as { status?: number } | null | undefined)?.status;

            if (status === 401 || status === 403) {
                return null;
            }

            throw new Error(result?.error?.message ?? "Could not refresh the session");
        } catch (error) {
            const status = (error as { status?: number } | null)?.status;

            if (status === 401 || status === 403) {
                return null;
            }

            throw error;
        }
    }, []);

    // Send a request with a valid token. If the token has expired, get a new
    // one and try once more, so the user is not signed out while the session
    // is still valid.
    const authorizedRequest = useCallback(
        async <T,>(request: (token: string) => Promise<T>): Promise<T> => {
            const token = sessionTokenRef.current ?? (await fetchNewToken());

            if (!token) {
                clearSession();
                throw new ApiError("Your session has ended. Please sign in again.", 401);
            }

            try {
                return await request(token);
            } catch (error) {
                if (!(error instanceof ApiError) || error.status !== 401) {
                    throw error;
                }

                // The token has expired. Get a new one and try once more.
                const freshToken = await fetchNewToken();

                if (!freshToken) {
                    clearSession();
                    throw error;
                }

                try {
                    return await request(freshToken);
                } catch (retryError) {
                    // A second 401 means the session is no longer valid.
                    if (retryError instanceof ApiError && retryError.status === 401) {
                        clearSession();
                    }
                    throw retryError;
                }
            }
        },
        [clearSession, fetchNewToken],
    );

    const refreshData = useCallback(async () => {
        // Wait for any refresh already in progress, then fetch again. Callers
        // like generatePlan() must see the data created by their own request,
        // so a running refresh must not cause them to skip the fetch.
        if (refreshPromiseRef.current) {
            await refreshPromiseRef.current;
        }

        if (!sessionTokenRef.current) return;

        const run = (async () => {
            try {
                const roadmapData = await authorizedRequest((token) => api.getCurrentPlan(token));

                setRoadmap({
                    id: roadmapData.id,
                    userId: roadmapData.userId,
                    overview: roadmapData.roadmapJson.overview,
                    weeklySchedule: roadmapData.roadmapJson.weeklySchedule,
                    strategy: roadmapData.roadmapJson.strategy,
                    version: roadmapData.version,
                    createdAt: roadmapData.createdAt,
                });
                setCompletedTasks(
                    new Set(
                        (roadmapData.completedTasks ?? []).map((task) =>
                            taskKey(task.dayIndex, task.taskIndex),
                        ),
                    ),
                );
            } catch (error) {
                // A 401 has already cleared the session inside authorizedRequest.
                if (error instanceof ApiError && error.status === 401) {
                    return;
                }

                // No plan yet - this is a new user who still needs onboarding.
                if (error instanceof ApiError && error.status === 404) {
                    setRoadmap(null);
                    setCompletedTasks(new Set());
                    return;
                }

                // Anything else (for example the auth service being briefly
                // unavailable) should not wipe a roadmap that is already on screen.
                console.error("Error refreshing data:", error);
            }
        })();

        refreshPromiseRef.current = run;

        try {
            await run;
        } finally {
            if (refreshPromiseRef.current === run) {
                refreshPromiseRef.current = null;
            }
        }
    }, [authorizedRequest]);

    useEffect(() => {
        async function loadUser() {
            try {
                const result = await authClient.getSession();

                if (result && result.data?.user) {
                    sessionTokenRef.current = result.data.session?.token ?? null;
                    setUser(result.data.user);

                    await refreshData();
                } else {
                    clearSession();
                }
            } catch (err) {
                clearSession();
                console.error(err);
            } finally {
                setIsLoading(false);
            }
        }

        loadUser();
    }, [refreshData, clearSession]);

    async function saveProfile(
        profileData: Omit<UserProfile, "userId" | "updatedAt">,
    ) {
        if (!sessionTokenRef.current) {
            throw new Error(
                "User must be authenticated to save profile",
            );
        }

        await authorizedRequest((token) => api.saveProfile(token, profileData));

        await refreshData();
    }

    async function generatePlan() {
        if (!sessionTokenRef.current) {
            throw new Error(
                "User must be authenticated to generate roadmap",
            );
        }

        await authorizedRequest((token) => api.generatePlan(token));

        await refreshData();
    }

    // These are stable (useCallback) so effects that call them do not
    // re-run on every render.
    const listPlanVersions = useCallback(async () => {
        const data = await authorizedRequest((token) =>
            api.getPlanVersions(token),
        );
        return data.versions;
    }, [authorizedRequest]);

    const getPlanVersion = useCallback(
        (version: number) =>
            authorizedRequest((token) => api.getPlanVersion(token, version)),
        [authorizedRequest],
    );

    const getProfile = useCallback(
        () => authorizedRequest((token) => api.getProfile(token)),
        [authorizedRequest],
    );

    async function setTaskCompleted(
        dayIndex: number,
        taskIndex: number,
        completed: boolean,
    ) {
        if (!sessionTokenRef.current) {
            throw new Error("User must be authenticated to save progress");
        }

        const key = taskKey(dayIndex, taskIndex);
        const apply = (done: boolean) => {
            setCompletedTasks((prev) => {
                const next = new Set(prev);
                if (done) next.add(key);
                else next.delete(key);
                return next;
            });
        };

        // Show the change at once, and undo it if the server rejects it.
        apply(completed);

        try {
            await authorizedRequest((token) =>
                api.setTaskCompleted(token, dayIndex, taskIndex, completed),
            );
        } catch (error) {
            apply(!completed);
            throw error;
        }
    }

    return (
        <AuthContext.Provider
        value={{
            user,

            roadmap,

            isLoading,

            saveProfile,

            generatePlan,

            completedTasks,

            setTaskCompleted,

            listPlanVersions,

            getPlanVersion,

            getProfile,
        }}
        >
        {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const context = useContext(AuthContext);

    if (!context) {
        throw new Error(
        "useAuth must be used within an AuthProvider",
        );
    }

    return context;
}
