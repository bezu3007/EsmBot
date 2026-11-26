import { Router } from "express";
import type { Bot } from "grammy";
import { openDiscussion } from "../../services/discussion.service.js";
import { openDiscussionSchema } from "../../types/discussion.types.js";
import { requireApiKey } from "../middleware/auth.middleware.js";

export function createDiscussionRouter(
  bot: Bot,
  botUsername?: string
): Router {
  const router = Router();

  router.use(requireApiKey);

  router.post("/open", async (req, res, next) => {
    try {
      const payload = openDiscussionSchema.parse(req.body);
      const result = await openDiscussion(bot, payload, botUsername);
      res.status(result.existing ? 200 : 201).json(result);
    } catch (error) {
      next(error);
    }
  });

  return router;
}