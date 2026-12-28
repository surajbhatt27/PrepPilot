import { createSign, generateKeyPairSync, type KeyObject } from "node:crypto";
import type { PlanData } from "../src/lib/ai";

/** Fake Neon Auth base URL. Tests answer its requests, so no network is used. */
export const TEST_AUTH_URL = "https://auth.example.test";

const goodKeys = generateKeyPairSync("rsa", { modulusLength: 2048 });
const wrongKeys = generateKeyPairSync("rsa", { modulusLength: 2048 });

/** Public key of the fake Neon Auth instance, in JWKS form. */
export const testJwk = {
    ...goodKeys.publicKey.export({ format: "jwk" }),
    kid: "test-key",
    alg: "RS256",
    use: "sig",
};

function signWith(privateKey: KeyObject, payload: object): string {
    const header = Buffer.from(
        JSON.stringify({ alg: "RS256", typ: "JWT", kid: "test-key" }),
    ).toString("base64url");
    const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
    const data = `${header}.${body}`;
    const signer = createSign("RSA-SHA256");
    signer.update(data);
    signer.end();
    return `${data}.${signer.sign(privateKey).toString("base64url")}`;
}

/** A correctly signed session token for the user. */
export function signToken(userId: string): string {
    return signWith(goodKeys.privateKey, {
        sub: userId,
        email: `${userId}@example.test`,
        exp: Math.floor(Date.now() / 1000) + 3600,
    });
}

/** A token with a valid shape but a signature from a different key. */
export function signBadToken(userId: string): string {
    return signWith(wrongKeys.privateKey, {
        sub: userId,
        exp: Math.floor(Date.now() / 1000) + 3600,
    });
}

/** A correctly signed token whose expiry is in the past. */
export function signExpiredToken(userId: string): string {
    return signWith(goodKeys.privateKey, {
        sub: userId,
        exp: Math.floor(Date.now() / 1000) - 3600,
    });
}

/** Minimal valid plan used by the AI and API tests. */
export const samplePlan: PlanData = {
    overview: {
        targetRole: "SDE internship",
        studyFrequency: "5 days per week",
        learningStyle: "balanced",
        focusArea: "dsa",
        notes: "Stay consistent.",
    },
    weeklySchedule: [
        {
            day: "Monday",
            focus: "DSA",
            tasks: [
                {
                    title: "Arrays",
                    type: "DSA",
                    duration: "1 hour",
                    difficulty: "easy",
                },
            ],
        },
    ],
    strategy: "Practice daily.",
};
