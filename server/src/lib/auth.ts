import 'dotenv/config';
import {
    createHash,
    createPublicKey,
    verify as verifySignature,
    type webcrypto,
} from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

/**
 * Neon Auth stores the primary session in this cookie.
 *
 * The API accepts it directly when the browser can reach the API on the same
 * origin as the cookie (for example when auth is proxied through the API).
 * When the frontend and the API live on different origins - the case in this
 * project - the browser cannot attach the cookie, so the session token is
 * sent as `Authorization: Bearer <token>` instead. Both paths end up in the
 * same place: the token is verified against Neon Auth below.
 */
const SESSION_COOKIE_NAME = '__Secure-neon-auth.session_token';

/**
 * Neon Auth can take several seconds to answer on a cold start (a free tier
 * instance spins up on the first request), so the timeout is generous. If it
 * is exceeded the request fails closed with a 503 rather than being treated
 * as an unauthenticated request.
 */
const VERIFY_TIMEOUT_MS = 10_000;

/** How long a verified session is reused before we ask Neon Auth again. */
const CACHE_TTL_MS = 30_000;

export interface AuthenticatedUser {
    id: string;
    email: string | null;
}

/** The part of Neon Auth's /get-session response this server relies on. */
interface NeonAuthSessionResponse {
    session?: { id?: string; token?: string; userId?: string } | null;
    user?: { id?: string; email?: string } | null;
}

declare global {
    // eslint-disable-next-line @typescript-eslint/no-namespace
    namespace Express {
        interface Request {
            auth?: { user: AuthenticatedUser };
        }
    }
}

/**
 * The Neon Auth instance that issues sessions. Same URL the frontend uses as
 * VITE_NEON_AUTH_URL.
 */
export function getAuthBaseUrl(): string {
    const url = process.env.NEON_AUTH_BASE_URL?.trim();

    if (!url) {
        throw new Error(
            'NEON_AUTH_BASE_URL is not set. It must point at your Neon Auth instance ' +
                '(the same URL the frontend uses as VITE_NEON_AUTH_URL).',
        );
    }

    return url.replace(/\/+$/, '');
}

/**
 * Verify an opaque session cookie value with Neon Auth.
 *
 * This is the authoritative check for cookie sessions - the token is never
 * decoded locally, so a forged or expired token cannot produce a user id.
 */
async function verifySessionToken(token: string): Promise<AuthenticatedUser | null> {
    const response = await fetch(`${getAuthBaseUrl()}/get-session`, {
        headers: {
            Cookie: `${SESSION_COOKIE_NAME}=${token}`,
        },
        signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS),
    });

    if (!response.ok) {
        // Neon Auth answers 401 for an unknown, expired or revoked session.
        return null;
    }

    const body = (await response.json().catch(() => null)) as NeonAuthSessionResponse | null;

    if (!body?.user?.id) {
        return null;
    }

    return {
        id: String(body.user.id),
        email: typeof body.user.email === 'string' ? body.user.email : null,
    };
}

interface JwtHeader {
    alg?: string;
    kid?: string;
}

interface JwtPayload {
    sub?: unknown;
    email?: unknown;
    exp?: unknown;
    iss?: unknown;
    aud?: unknown;
}

interface JwksKey {
    kid?: string;
    alg?: string;
    kty?: string;
    crv?: string;
    x?: string;
    y?: string;
    n?: string;
    e?: string;
}

/** How long fetched public keys are reused before we fetch them again. */
const JWKS_TTL_MS = 10 * 60 * 1000;

let jwksCache: { keys: JwksKey[]; expiresAt: number } | null = null;

async function getJwks(forceRefresh = false): Promise<JwksKey[]> {
    const now = Date.now();

    if (!forceRefresh && jwksCache && jwksCache.expiresAt > now) {
        return jwksCache.keys;
    }

    const response = await fetch(`${getAuthBaseUrl()}/.well-known/jwks.json`, {
        signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS),
    });

    if (!response.ok) {
        throw new Error(`Failed to fetch Neon Auth JWKS: HTTP ${response.status}`);
    }

    const body = (await response.json().catch(() => null)) as { keys?: JwksKey[] } | null;
    const keys = Array.isArray(body?.keys) ? body.keys : [];

    jwksCache = { keys, expiresAt: now + JWKS_TTL_MS };

    return keys;
}

function decodeJwtPart<T>(part: string): T | null {
    try {
        return JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as T;
    } catch {
        return null;
    }
}

function verifyJwtSignature(
    alg: string,
    data: Buffer,
    signature: Buffer,
    jwk: JwksKey,
): boolean {
    const key = createPublicKey({ key: jwk as webcrypto.JsonWebKey, format: 'jwk' });

    switch (alg) {
        case 'EdDSA':
            return verifySignature(null, data, key, signature);
        case 'RS256':
            return verifySignature('RSA-SHA256', data, key, signature);
        case 'ES256':
            return verifySignature(
                'sha256',
                data,
                { key, dsaEncoding: 'ieee-p1363' },
                signature,
            );
        default:
            return false;
    }
}

/**
 * Verify a Neon Auth session JWT (the token the browser SDK sends as a
 * bearer token). The signature is checked against Neon Auth's public JWKS,
 * and the issuer, audience, expiry and subject are all validated.
 */
async function verifyJwtSession(token: string): Promise<AuthenticatedUser | null> {
    const parts = token.split('.');

    if (parts.length !== 3) {
        return null;
    }

    const [headerPart, payloadPart, signaturePart] = parts;
    const header = decodeJwtPart<JwtHeader>(headerPart);
    const payload = decodeJwtPart<JwtPayload>(payloadPart);

    if (!header || !payload || typeof header.alg !== 'string') {
        return null;
    }

    let jwk: JwksKey | undefined;
    const findKey = (keys: JwksKey[]) =>
        header.kid
            ? keys.find((key) => key.kid === header.kid)
            : keys[0];

    jwk = findKey(await getJwks());

    if (!jwk) {
        // Key rotation: fetch fresh keys once, then look again.
        jwk = findKey(await getJwks(true));
    }

    if (!jwk || (jwk.alg && jwk.alg !== header.alg)) {
        return null;
    }

    const signatureOk = verifyJwtSignature(
        header.alg,
        Buffer.from(`${headerPart}.${payloadPart}`),
        Buffer.from(signaturePart, 'base64url'),
        jwk,
    );

    if (!signatureOk) {
        return null;
    }

    const nowSeconds = Math.floor(Date.now() / 1000);

    if (typeof payload.exp !== 'number' || payload.exp <= nowSeconds - 60) {
        return null;
    }

    const authBaseUrl = getAuthBaseUrl();
    const authOrigin = new URL(authBaseUrl).origin;

    if (payload.iss !== undefined && payload.iss !== authOrigin && payload.iss !== authBaseUrl) {
        return null;
    }

    if (payload.aud !== undefined) {
        const audience = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
        const audienceOk = audience.some(
            (value) => value === authBaseUrl || value === authOrigin,
        );
        if (!audienceOk) {
            return null;
        }
    }

    if (typeof payload.sub !== 'string' || !payload.sub) {
        return null;
    }

    return {
        id: payload.sub,
        email: typeof payload.email === 'string' ? payload.email : null,
    };
}

/**
 * Short-lived cache so a page load does not fan out into one network call per
 * request. Keys are hashed so raw session tokens are not held in memory.
 */
const sessionCache = new Map<string, { user: AuthenticatedUser; expiresAt: number }>();

/** Upper bound so the cache cannot grow without limit. */
const MAX_CACHE_ENTRIES = 1000;

function hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
}

/** Drop expired entries, then the oldest ones if the cache is still full. */
function pruneCache(now: number): void {
    for (const [key, entry] of sessionCache) {
        if (entry.expiresAt <= now) {
            sessionCache.delete(key);
        }
    }

    while (sessionCache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = sessionCache.keys().next().value;
        if (oldestKey === undefined) break;
        sessionCache.delete(oldestKey);
    }
}

async function resolveUser(token: string): Promise<AuthenticatedUser | null> {
    const key = hashToken(token);
    const now = Date.now();
    const cached = sessionCache.get(key);

    if (cached && cached.expiresAt > now) {
        return cached.user;
    }

    // A JWT comes from the browser SDK's getSession(); an opaque value is the
    // session cookie itself. Each path has its own verification method.
    const user = token.split('.').length === 3
        ? await verifyJwtSession(token)
        : await verifySessionToken(token);

    if (user) {
        if (!cached && sessionCache.size >= MAX_CACHE_ENTRIES) {
            pruneCache(now);
        }
        sessionCache.set(key, { user, expiresAt: Date.now() + CACHE_TTL_MS });
    } else {
        sessionCache.delete(key);
    }

    return user;
}

/**
 * Pull the session token out of the request. The cookie is preferred; the
 * Authorization header is the fallback for cross-origin API calls.
 */
function extractSessionToken(req: Request): string | null {
    const header = req.headers.authorization;

    if (header?.startsWith('Bearer ')) {
        const token = header.slice('Bearer '.length).trim();
        if (token) {
            return token;
        }
    }

    const cookieToken = req.cookies?.[SESSION_COOKIE_NAME];
    return cookieToken ? String(cookieToken) : null;
}

/**
 * Express middleware that rejects any request without a valid session.
 *
 * On success `req.auth.user.id` holds the verified user id. Handlers must read
 * the user id from here and never from the request body or query string.
 */
export function requireAuth(req: Request, res: Response, next: NextFunction): void {
    const token = extractSessionToken(req);

    if (!token) {
        res.status(401).json({ error: 'Authentication required' });
        return;
    }

    resolveUser(token)
        .then((user) => {
            if (!user) {
                res.status(401).json({ error: 'Invalid or expired session' });
                return;
            }

            req.auth = { user };
            next();
        })
        .catch((error) => {
            console.error('Session verification failed:', error);
            res.status(503).json({ error: 'Authentication service unavailable' });
        });
}

/**
 * The verified user id for a request that passed through `requireAuth`.
 */
export function getUserId(req: Request): string {
    const userId = req.auth?.user.id;

    if (!userId) {
        throw new Error('getUserId() called on a request that was not authenticated');
    }

    return userId;
}
