import { Router } from "express";

export function createHealthRouter(botUsername?: string): Router {
  const router = Router();

  router.get("/", (_req, res) => {
    res.json({
      success: true,
      status: "ok",
      service: "esm-telegram-bot",
      botUsername: botUsername ?? null,
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  return router;
}