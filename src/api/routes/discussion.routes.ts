import { Router } from "express";
import type { Bot } from "grammy";
import {
  closeDiscussion,
  openDiscussion,
  updateDiscussion,
} from "../../services/discussion.service.js";
import {
  closeDiscussionSchema,
  openDiscussionSchema,
  updateDiscussionSchema,
} from "../../types/discussion.types.js";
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

  router.post("/update", async (req, res, next) => {
    try {
      const payload = updateDiscussionSchema.parse(req.body);
      const result = await updateDiscussion(bot, payload);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post("/close", async (req, res, next) => {
    try {
      const payload = closeDiscussionSchema.parse(req.body);
      const result = await closeDiscussion(bot, payload);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  return router;
}