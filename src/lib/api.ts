import type {
    CurrentPlanResponse,
    GeneratePlanResponse,
    GeneratePlanStatus,
    PlanVersionsResponse,
    SavedProfile,
    UserProfile,
} from "../types";

const BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001';

/** An error carrying the HTTP status, so callers can react to 401. */
export class ApiError extends Error {
    status: number;

    constructor(message: string, status: number) {
        super(message);
        this.name = 'ApiError';
        this.status = status;
    }
}

/**
 * The session token identifies the caller. The API verifies it against Neon
 * Auth and derives the user id from it, so no user id is ever sent by the
 * client - a client-supplied id would be meaningless and forgeable.
 */
function authHeaders(token: string): Record<string, string> {
    return {
        "Content-type": "application/json",
        "Authorization": `Bearer ${token}`,
    };
}

async function request<T>(path: string, init: RequestInit): Promise<T> {
    const res = await fetch(`${BASE_URL}/api${path}`, {
        ...init,
        credentials: 'include',
    });

    if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new ApiError(
            (body as { error?: string }).error || "Request failed",
            res.status,
        );
    }

    return res.json() as Promise<T>;
}

function post<T>(path: string, body: object, token: string): Promise<T> {
    return request<T>(path, {
        method: "POST",
        headers: authHeaders(token),
        body: JSON.stringify(body),
    });
}

function get<T>(path: string, token: string): Promise<T> {
    return request<T>(path, {
        method: "GET",
        headers: authHeaders(token),
    });
}

function put<T>(path: string, token: string): Promise<T> {
    return request<T>(path, {
        method: "PUT",
        headers: authHeaders(token),
    });
}

function del<T>(path: string, token: string): Promise<T> {
    return request<T>(path, {
        method: "DELETE",
        headers: authHeaders(token),
    });
}

interface TaskProgressResponse {
    completed: boolean;
    dayIndex: number;
    taskIndex: number;
    completedAt?: string;
}

export const api = {
    getProfile: (token: string) => {
        return get<SavedProfile>('/profile', token);
    },

    saveProfile: (
        token: string,
        profile: Omit<UserProfile, "userId" | "updatedAt">,
    ) => {
        return post<{ succeed: boolean }>('/profile', profile, token);
    },

    generatePlan: (token: string) => {
        return post<GeneratePlanResponse>('/roadmap/generate', {}, token);
    },

    getGenerateStatus: (token: string) => {
        return get<GeneratePlanStatus>('/roadmap/generate/status', token);
    },

    getCurrentPlan: (token: string) => {
        return get<CurrentPlanResponse>('/roadmap/current', token);
    },

    getPlanVersions: (token: string) => {
        return get<PlanVersionsResponse>('/roadmap/versions', token);
    },

    getPlanVersion: (token: string, version: number) => {
        return get<CurrentPlanResponse>(`/roadmap/versions/${version}`, token);
    },

    setTaskCompleted: (
        token: string,
        dayIndex: number,
        taskIndex: number,
        completed: boolean,
    ) => {
        const path = `/roadmap/current/tasks/${dayIndex}/${taskIndex}`;
        return completed
            ? put<TaskProgressResponse>(path, token)
            : del<TaskProgressResponse>(path, token);
    },
};
