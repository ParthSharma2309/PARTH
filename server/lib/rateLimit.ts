import type { Request, Response, NextFunction } from 'express';
import { env } from './env.js';

interface RateLimitOptions {
  windowMs?: number;
  max?: number;
  key?: (req: Request) => string;
}

interface ClientRecord {
  count: number;
  resetTime: number;
}

// Per-process in-memory store: each server instance maintains independent rate-limit counters.
const activeStores: Map<string, ClientRecord>[] = [];

// Periodic sweep every 60s to remove expired records
const sweepInterval = setInterval(() => {
  const now = Date.now();
  for (const store of activeStores) {
    for (const [key, record] of store.entries()) {
      if (now > record.resetTime) {
        store.delete(key);
      }
    }
  }
}, 60000);
sweepInterval.unref();

export function rateLimit(options: RateLimitOptions) {
  const windowMs = options.windowMs || 60000;
  const routeMax = options.max ?? env.RATE_LIMIT_PER_MIN;
  const effectiveMax = Math.min(routeMax, env.RATE_LIMIT_PER_MIN);

  const keyFn =
    options.key ||
    ((req: Request) => {
      if (req.user?.kind === 'user' && req.user.uid) {
        return `uid:${req.user.uid}`;
      }
      // Express `trust proxy` populates req.ip safely; never read raw X-Forwarded-For directly.
      return req.ip || req.socket?.remoteAddress || 'unknown';
    });

  // Per-process in-memory Map store for this route limiter
  const store = new Map<string, ClientRecord>();
  activeStores.push(store);

  return function rateLimitMiddleware(req: Request, res: Response, next: NextFunction) {
    const key = keyFn(req);
    const now = Date.now();

    let record = store.get(key);

    if (!record || now > record.resetTime) {
      record = { count: 1, resetTime: now + windowMs };
      store.set(key, record);
    } else {
      record.count += 1;
    }

    const remaining = Math.max(0, effectiveMax - record.count);
    const resetSeconds = Math.ceil(record.resetTime / 1000);
    const retryAfterSeconds = Math.max(1, Math.ceil((record.resetTime - now) / 1000));

    res.setHeader('RateLimit-Limit', effectiveMax);
    res.setHeader('RateLimit-Remaining', remaining);
    res.setHeader('RateLimit-Reset', resetSeconds);

    if (record.count > effectiveMax) {
      res.setHeader('Retry-After', retryAfterSeconds);
      const requestId =
        (res.getHeader('X-Request-Id') as string) || (req.id ? String(req.id) : '');
      return res.status(429).json({
        error: `Rate limit exceeded. Maximum ${effectiveMax} requests per minute allowed for this account.`,
        code: 'RATE_LIMIT_EXCEEDED',
        requestId,
      });
    }

    next();
  };
}
