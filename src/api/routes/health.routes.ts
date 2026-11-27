import { Router } from "express";
import { getUnifiedDiscussionGroupId } from "../../config/developer-groups.js";
import { getMapperDiagnostics } from "../../config/employees.js";

export function createHealthRouter(botUsername?: string): Router {
  const router = Router();

  router.get("/", (_req, res) => {
    const mapper = getMapperDiagnostics();
    res.json({
      success: true,
      status: "ok",
      service: "esm-telegram-bot",
      botUsername: botUsername ?? null,
      unifiedGroupConfigured: Boolean(getUnifiedDiscussionGroupId()),
      mapperLoaded: mapper.mapperLoaded,
      mapperEntryCount: mapper.mapperEntryCount,
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  return router;
}