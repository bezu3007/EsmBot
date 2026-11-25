import type { CommandContext, Context } from "grammy";
import { logger } from "../../utils/logger.js";

export async function handleHelpCommand(
  ctx: CommandContext<Context>
): Promise<void> {
  logger.info("Processed /help command", {
    telegramId: ctx.from ? String(ctx.from.id) : null,
  });

  const message = [
    "<b>ESM Discussion Bot — Help</b>",
    "",
    "This bot connects the Escalation Management System (ESM) with Telegram Forum Topics so teams can collaborate directly inside Telegram.",
    "",
    "<b>How it works:</b>",
    "1. Start this bot with /start so your Telegram account can be registered.",
    "2. When a case discussion is opened in ESM, the bot creates a dedicated Forum Topic inside the assigned developer's Telegram group.",
    "3. If a case participant is not yet a member of that group, the bot issues a join-request invitation link and verifies their identity before approving access.",
    "4. All case communication takes place directly inside that Telegram Forum Topic.",
    "",
    "<b>Available commands:</b>",
    "/start — Register your Telegram account with the bot",
    "/me — View your Telegram ID, mapped ESM employee details, role, and registration status",
    "/help — Show this help message",
  ].join("\n");

  await ctx.reply(message, { parse_mode: "HTML" });
}
