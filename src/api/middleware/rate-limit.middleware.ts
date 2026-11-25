import type { NextFunction, Request, Response } from "express";
import { AppError } from "../../utils/errors.js";

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 60;
const buckets = new Map<string, RateLimitBucket>();

export function apiRateLimiter(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const now = Date.now();
  const key = req.ip || req.socket.remoteAddress || "unknown";

  const existing = buckets.get(key);
  if (!existing || existing.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + WINDOW_MS });
    next();
    return;
  }

  if (existing.count >= MAX_REQUESTS_PER_WINDOW) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((existing.resetAt - now) / 1000)
    );
    res.setHeader("Retry-After", String(retryAfterSeconds));
    next(
      new AppError(
        429,
        "Too many requests. Please wait before retrying.",
        "RATE_LIMITED"
      )
    );
    return;
  }

  existing.count += 1;
  next();
}