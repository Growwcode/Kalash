import type { Request, Response, NextFunction } from 'express';
import { rateLimit } from 'express-rate-limit';
import { sendError } from '../common/response.js';

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function sanitizeValue(value: any, depth = 0): any {
  if (depth > 12 || value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const clean: Record<string, any> = {};
    for (const [k, v] of Object.entries(value)) {
      if (FORBIDDEN_KEYS.has(k) || k.startsWith('$') || k.includes('.')) {
        continue; // Drop NoSQL operator injection & prototype pollution keys
      }
      clean[k] = sanitizeValue(v, depth + 1);
    }
    return clean;
  }
  return value;
}

/**
 * Strips MongoDB operator injection keys ($, .) and prototype pollution keys
 * from request body, query, and params.
 */
export function noSqlSanitizeMiddleware(req: Request, _res: Response, next: NextFunction): void {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeValue(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    for (const k of Object.keys(req.query)) {
      if (FORBIDDEN_KEYS.has(k) || k.startsWith('$') || k.includes('.')) {
        delete (req.query as any)[k];
      }
    }
  }
  if (req.params && typeof req.params === 'object') {
    for (const k of Object.keys(req.params)) {
      if (typeof req.params[k] === 'string' && (req.params[k].includes('$') || req.params[k].includes('\0'))) {
        req.params[k] = req.params[k].replace(/[$\0]/g, '');
      }
    }
  }
  next();
}

/**
 * Global API limiter — generous for real POS/waiter/customer traffic, blocks floods.
 */
export const globalApiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: Number(process.env.RATE_LIMIT_API_PER_MIN || 600),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (req, res) => {
    sendError(res, 429, 'TOO_MANY_REQUESTS', 'Too many requests. Please slow down and try again.', req);
  },
});

/**
 * Strict auth limiter — prevents credential stuffing & brute force.
 */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.RATE_LIMIT_AUTH_PER_15MIN || 60),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  handler: (req, res) => {
    sendError(res, 429, 'TOO_MANY_LOGIN_ATTEMPTS', 'Too many failed authentication attempts. Please try again in 15 minutes.', req);
  },
});

/**
 * Public guest endpoint limiter — protects guest orders, bookings, and waiter calls from spam.
 */
export const guestWriteLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: Number(process.env.RATE_LIMIT_GUEST_WRITE_PER_MIN || 30),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (req, res) => {
    sendError(res, 429, 'RATE_LIMIT_EXCEEDED', 'Too many guest requests from this device. Please wait a minute.', req);
  },
});

/**
 * In-memory per-account brute-force backoff (pairs with IP rate limit).
 */
interface LoginFailureState {
  count: number;
  lockedUntil: number;
}
const loginFailures = new Map<string, LoginFailureState>();

setInterval(() => {
  const now = Date.now();
  for (const [k, v] of loginFailures.entries()) {
    if (v.lockedUntil < now && v.count < 3) {
      loginFailures.delete(k);
    }
  }
}, 5 * 60 * 1000).unref();

export function checkLoginLockout(email: string): number {
  const state = loginFailures.get(email);
  if (!state) return 0;
  const remaining = state.lockedUntil - Date.now();
  return remaining > 0 ? Math.ceil(remaining / 1000) : 0;
}

export function recordLoginFailure(email: string): void {
  const cur = loginFailures.get(email) ?? { count: 0, lockedUntil: 0 };
  cur.count += 1;
  if (cur.count >= 8) {
    cur.lockedUntil = Date.now() + 15 * 60 * 1000; // 15 min lockout after 8 consecutive failures
  } else if (cur.count >= 5) {
    cur.lockedUntil = Date.now() + 60 * 1000; // 1 min cooldown after 5 failures
  }
  loginFailures.set(email, cur);
}

export function clearLoginFailures(email: string): void {
  loginFailures.delete(email);
}

/**
 * Structured JSON access logger with slow-request warning.
 */
export function requestLoggerMiddleware(req: Request, res: Response, next: NextFunction): void {
  const started = performance.now();
  res.on('finish', () => {
    const durationMs = Math.round(performance.now() - started);
    if (req.originalUrl === '/api/v1/health' && res.statusCode < 400) return;
    const isSlow = durationMs >= 500;
    const isErr = res.statusCode >= 400;
    if (process.env.BACKEND_ENV !== 'production' || isSlow || isErr) {
      const entry = {
        level: isErr ? (res.statusCode >= 500 ? 'error' : 'warn') : isSlow ? 'warn' : 'info',
        requestId: (req as any).requestId,
        method: req.method,
        path: req.originalUrl,
        status: res.statusCode,
        durationMs,
        slow: isSlow || undefined,
      };
      console.log(JSON.stringify(entry));
    }
  });
  next();
}
