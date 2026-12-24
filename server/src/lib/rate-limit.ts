import type { NextFunction, Request, Response } from 'express';

interface Bucket {
    count: number;
    resetAt: number;
}

export interface RateLimitOptions {
    /** Length of the window in milliseconds. */
    windowMs: number;
    /** Maximum number of requests allowed per window, per key. */
    max: number;
    /** Identifies the caller. Defaults to the remote address. */
    keyGenerator?: (req: Request) => string;
    /** Message returned when the limit is hit. */
    message?: string;
}

/**
 * A small in-memory fixed-window rate limiter.
 *
 * This is deliberately dependency free and per-process: it protects the paid
 * AI endpoint from a single client looping requests, not from a distributed
 * attack. Put a real limiter in front of the service for that.
 */
export function rateLimit(options: RateLimitOptions) {
    const buckets = new Map<string, Bucket>();

    function sweep(now: number) {
        for (const [key, bucket] of buckets) {
            if (bucket.resetAt <= now) {
                buckets.delete(key);
            }
        }
    }

    return function rateLimitMiddleware(req: Request, res: Response, next: NextFunction): void {
        const key = options.keyGenerator ? options.keyGenerator(req) : req.ip ?? 'unknown';
        const now = Date.now();

        // Drop expired buckets occasionally so the map cannot grow forever.
        if (buckets.size > 5000) {
            sweep(now);
        }

        const bucket = buckets.get(key);

        if (!bucket || bucket.resetAt <= now) {
            buckets.set(key, { count: 1, resetAt: now + options.windowMs });
            next();
            return;
        }

        bucket.count += 1;

        if (bucket.count > options.max) {
            const retryAfter = Math.ceil((bucket.resetAt - now) / 1000);
            res.setHeader('Retry-After', String(retryAfter));
            res.status(429).json({
                error: options.message ?? 'Too many requests. Please try again later.',
            });
            return;
        }

        next();
    };
}
