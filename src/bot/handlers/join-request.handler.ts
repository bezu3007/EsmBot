import type { Bot, Context } from "grammy";
import { processJoinRequest } from "../../services/membership.service.js";
import { logger } from "../../utils/logger.js";

export function registerJoinRequestHandler(bot: Bot): void {
  bot.on("chat_join_request", async (ctx: Context) => {
    const request = ctx.chatJoinRequest;
    if (!request) {
      return;
    }

    const fullName =
      [request.from.first_name, request.from.last_name]
        .filter(Boolean)
        .join(" ") ||
      request.from.username ||
      "Unknown User";

    try {
      await processJoinRequest(bot, {
        groupId: String(request.chat.id),
        groupTitle: "title" in request.chat ? request.chat.title : undefined,
        telegramUserId: request.from.id,
        username: request.from.username,
        fullName,
        inviteLink: request.invite_link?.invite_link,
      });
    } catch (error) {
      logger.error("Failed handling chat_join_request", {
        groupId: String(request.chat.id),
        telegramUserId: String(request.from.id),
        error,
      });
    }
  });
}