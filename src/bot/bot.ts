import { Bot } from "grammy";
import { handleHelpCommand } from "./commands/help.command.js";
import { handleMeCommand } from "./commands/me.command.js";
import { handleStartCommand } from "./commands/start.command.js";
import { logger } from "../utils/logger.js";

export function createTelegramBot(botToken: string): Bot {
  const bot = new Bot(botToken);

  bot.command("start", handleStartCommand);
  bot.command("me", handleMeCommand);
  bot.command("help", handleHelpCommand);

  bot.catch((err) => {
    logger.error("Unhandled Telegram bot error", {
      updateId: err.ctx.update.update_id,
      error: err.error,
    });
  });

  return bot;
}
