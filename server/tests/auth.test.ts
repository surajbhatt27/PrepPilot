import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";
import {
    TEST_AUTH_URL,
    signBadToken,
    signExpiredToken,
    signToken,
    testJwk,
} from "./helpers";

process.env.NEON_AUTH_BASE_URL = TEST_AUTH_URL;

describe("requireAuth", () => {
    let requireAuth: typeof import("../src/lib/auth").requireAuth;

    beforeAll(async () => {
        vi.stubGlobal(
            "fetch",
            vi.fn(async () => Response.json({ keys: [testJwk] })),
        );
        ({ requireAuth } = await import("../src/lib/auth"));
    });

    afterAll(() => {
        vi.unstubAllGlobals();
    });

    function callRequireAuth(headers: Record<string, string> = {}) {
        return new Promise<{ status: number | null; body: unknown; userId?: string }>(
            (resolve) => {
                const req = { headers, cookies: {} } as unknown as Request;
                let status: number | null = null;
                const res = {
                    status(code: number) {
                        status = code;
                        return res;
                    },
                    json(body: unknown) {
                        resolve({ status, body });
                        return res;
                    },
                } as unknown as Response;

                requireAuth(req, res, () => {
                    resolve({ status: null, body: null, userId: req.auth?.user.id });
                });
            },
        );
    }

    it("returns 401 when the request has no token", async () => {
        const result = await callRequireAuth();

        expect(result.status).toBe(401);
        expect(result.body).toEqual({ error: "Authentication required" });
    });

    it("returns 401 when the token signature is wrong", async () => {
        const result = await callRequireAuth({
            authorization: `Bearer ${signBadToken("user-1")}`,
        });

        expect(result.status).toBe(401);
        expect(result.body).toEqual({ error: "Invalid or expired session" });
    });

    it("returns 401 when the token is expired", async () => {
        const result = await callRequireAuth({
            authorization: `Bearer ${signExpiredToken("user-1")}`,
        });

        expect(result.status).toBe(401);
        expect(result.body).toEqual({ error: "Invalid or expired session" });
    });

    it("calls next with the verified user id for a valid token", async () => {
        const result = await callRequireAuth({
            authorization: `Bearer ${signToken("user-1")}`,
        });

        expect(result.status).toBeNull();
        expect(result.userId).toBe("user-1");
    });
});
