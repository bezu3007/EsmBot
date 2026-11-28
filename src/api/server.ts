import express from "express";
import type { Bot } from "grammy";
import { loadEnv } from "../config/env.js";
import { AppError } from "../utils/errors.js";
import { logger } from "../utils/logger.js";
import { errorMiddleware } from "./middleware/error.middleware.js";
import { apiRateLimiter } from "./middleware/rate-limit.middleware.js";
import { createDiscussionRouter } from "./routes/discussion.routes.js";
import { createEmployeeRouter } from "./routes/employee.routes.js";
import { createHealthRouter } from "./routes/health.routes.js";

export interface HttpServerOptions {
  bot: Bot;
  botUsername?: string;
}

export function createHttpServer(options: HttpServerOptions): express.Express {
  const env = loadEnv();
  const app = express();

  app.disable("x-powered-by");

  const allowedOrigins = (env.CORS_ORIGIN || "http://localhost:3000")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");

    const origin = req.header("origin");
    if (origin && allowedOrigins.includes(origin)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
      res.setHeader(
        "Access-Control-Allow-Headers",
        "Content-Type,Authorization,X-API-Key"
      );
    }

    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }

    next();
  });

  app.use(express.json({ limit: "64kb" }));
  app.use("/api", apiRateLimiter);

  app.use((req, _res, next) => {
    logger.info("HTTP API request", {
      method: req.method,
      path: req.path,
    });
    next();
  });

  app.use("/api/health", createHealthRouter(options.botUsername));
  app.use(
    "/api/discussions",
    createDiscussionRouter(options.bot, options.botUsername)
  );
  app.use(
    "/api/employees",
    createEmployeeRouter(options.bot, options.botUsername)
  );

  app.use((_req, _res, next) => {
    next(new AppError(404, "Endpoint not found.", "NOT_FOUND"));
  });

  app.use(errorMiddleware);

  return app;
}