import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { loadEnv } from "../../config/env.js";
import { AppError } from "../../utils/errors.js";

function constantTimeMatch(provided: string, expected: string): boolean {
  const providedHash = crypto.createHash("sha256").update(provided).digest();
  const expectedHash = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(providedHash, expectedHash);
}

function extractApiKey(req: Request): string | undefined {
  const headerKey = req.header("x-api-key")?.trim();
  if (headerKey) {
    return headerKey;
  }

  const authHeader = req.header("authorization")?.trim();
  if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    return token || undefined;
  }

  return undefined;
}

export function requireApiKey(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  const env = loadEnv();
  const configuredKey = env.API_KEY;

  if (!configuredKey) {
    next(
      new AppError(
        503,
        "Bot HTTP API authentication is not configured (missing API_KEY).",
        "API_KEY_NOT_CONFIGURED"
      )
    );
    return;
  }

  const providedKey = extractApiKey(req);
  if (!providedKey || !constantTimeMatch(providedKey, configuredKey)) {
    next(new AppError(401, "Unauthorized: invalid or missing API key.", "UNAUTHORIZED"));
    return;
  }

  next();
}