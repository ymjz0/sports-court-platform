"use strict";

/**
 * Creates a lightweight in-memory IP-based rate limiter middleware.
 * Suitable for single-instance Node deployments; for multi-instance clusters,
 * back this with a shared store such as Redis.
 */
const createRateLimiter = ({
    windowMs = 15 * 60 * 1000,
    max = 20,
    message = "Too many requests. Please try again later.",
    keyGenerator = (req) => req.ip || req.socket?.remoteAddress || "unknown"
} = {}) => {
    const hits = new Map();
    const MAX_TRACKED_KEYS = 10_000;

    const cleanupInterval = setInterval(() => {
        const now = Date.now();
        for (const [key, entry] of hits.entries()) {
            if (entry.resetAt <= now) {
                hits.delete(key);
            }
        }
    }, Math.min(windowMs, 5 * 60 * 1000));
    cleanupInterval.unref();

    return (req, res, next) => {
        const now = Date.now();
        const key = String(keyGenerator(req) || "unknown");
        let entry = hits.get(key);

        if (!entry || entry.resetAt <= now) {
            if (hits.size >= MAX_TRACKED_KEYS) {
                const oldestKey = hits.keys().next().value;
                if (oldestKey !== undefined) {
                    hits.delete(oldestKey);
                }
            }
            entry = { count: 0, resetAt: now + windowMs };
        }

        entry.count += 1;
        hits.set(key, entry);

        const remaining = Math.max(0, max - entry.count);
        const retryAfterSeconds = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));

        res.setHeader("X-RateLimit-Limit", String(max));
        res.setHeader("X-RateLimit-Remaining", String(remaining));
        res.setHeader("X-RateLimit-Reset", String(Math.ceil(entry.resetAt / 1000)));

        if (entry.count > max) {
            res.setHeader("Retry-After", String(retryAfterSeconds));
            return res.status(429).json({
                success: false,
                message
            });
        }

        return next();
    };
};

module.exports = {
    createRateLimiter
};
