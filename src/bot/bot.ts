import { Bot } from "grammy";
import { handleHelpCommand } from "./commands/help.command.js";
import { handleMeCommand } from "./commands/me.command.js";
import { handleStartCommand } from "./commands/start.command.js";
import { registerJoinRequestHandler } from "./handlers/join-request.handler.js";
import { registerMembershipHandler } from "./handlers/membership.handler.js";
import { logger } from "../utils/logger.js";

export function createTelegramBot(botToken: string): Bot {
  const bot = new Bot(botToken);

  bot.command("start", (ctx) => handleStartCommand(ctx, bot));
  bot.command("me", handleMeCommand);
  bot.command("help", handleHelpCommand);

  registerJoinRequestHandler(bot);
  registerMembershipHandler(bot);

  bot.catch((err) => {
    logger.error("Unhandled Telegram bot error", {
      updateId: err.ctx.update.update_id,
      error: err.error,
    });
  });

  return bot;
}