import { describe, expect, it } from "vitest";
import type { Request, Response } from "express";
import { rateLimit } from "../src/lib/rate-limit";

describe("rateLimit", () => {
    it("lets 20 calls pass and returns 429 on the 21st", async () => {
        const middleware = rateLimit({
            windowMs: 60_000,
            max: 20,
            keyGenerator: () => "user-1",
            message: "Too many requests. Please try again later.",
        });

        for (let call = 1; call <= 20; call++) {
            const result = await callMiddleware(middleware);
            expect(result.passed).toBe(true);
        }

        const blocked = await callMiddleware(middleware);
        expect(blocked.passed).toBe(false);
        expect(blocked.status).toBe(429);
        expect(blocked.body).toEqual({ error: "Too many requests. Please try again later." });
        expect(Number(blocked.retryAfter)).toBeGreaterThan(0);
    });
});

function callMiddleware(
    middleware: ReturnType<typeof rateLimit>,
): Promise<{ passed: boolean; status?: number; body?: unknown; retryAfter?: string }> {
    return new Promise((resolve) => {
        const req = {} as Request;
        let status = 200;
        let retryAfter: string | undefined;

        const res = {
            setHeader(name: string, value: string) {
                if (name.toLowerCase() === "retry-after") {
                    retryAfter = value;
                }
                return res;
            },
            status(code: number) {
                status = code;
                return res;
            },
            json(body: unknown) {
                resolve({ passed: false, status, body, retryAfter });
                return res;
            },
        } as unknown as Response;

        middleware(req, res, () => {
            resolve({ passed: true, retryAfter });
        });
    });
}
