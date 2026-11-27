import type { Bot, CommandContext, Context } from "grammy";
import { findEmployeeByTelegramId } from "../../config/employees.js";
import { fulfillPendingInvitationsForEmployee } from "../../services/invitation.service.js";
import { recordBotStart } from "../../storage/bot-user.store.js";
import { escapeHtml } from "../../utils/format-message.js";
import { logger } from "../../utils/logger.js";

export async function handleStartCommand(
  ctx: CommandContext<Context>,
  bot?: Bot
): Promise<void> {
  if (!ctx.from) {
    return;
  }

  const telegramId = String(ctx.from.id);
  const displayName =
    [ctx.from.first_name, ctx.from.last_name].filter(Boolean).join(" ") ||
    ctx.from.username ||
    "there";

  recordBotStart({
    telegramId,
    username: ctx.from.username,
    firstName: ctx.from.first_name,
    lastName: ctx.from.last_name,
  });

  const matchedEmployee = findEmployeeByTelegramId(telegramId);

  logger.info("Processed /start command", {
    telegramId,
    matchedEmployeeId: matchedEmployee?.employeeId ?? null,
  });

  if (matchedEmployee) {
    const message = [
      `👋 <b>Welcome to the ESM Discussion Bot, ${escapeHtml(displayName)}!</b>`,
      "",
      "This bot coordinates Escalation Management System (ESM) case discussions inside dedicated Telegram Forum Topics.",
      "",
      "<b>Registration Status:</b> Verified ESM Employee",
      `<b>Employee Name:</b> ${escapeHtml(matchedEmployee.name)}`,
      `<b>ESM Employee ID:</b> <code>${escapeHtml(matchedEmployee.employeeId)}</code>`,
      `<b>Role:</b> ${escapeHtml(matchedEmployee.role)}`,
      `<b>Telegram ID:</b> <code>${escapeHtml(telegramId)}</code>`,
      "",
      "Your Telegram account is registered. When you are assigned to an ESM case discussion and need access to a developer group, this bot can send your invitation here.",
      "",
      "Use /me to check your profile or /help for instructions.",
    ].join("\n");

    await ctx.reply(message, { parse_mode: "HTML" });

    if (bot) {
      await fulfillPendingInvitationsForEmployee(bot, matchedEmployee, {
        includeActiveInvites: true,
      });
    }
    return;
  }

  const unmatchedMessage = [
    `👋 <b>Welcome to the ESM Discussion Bot, ${escapeHtml(displayName)}!</b>`,
    "",
    "This bot coordinates Escalation Management System (ESM) case discussions inside dedicated Telegram Forum Topics.",
    "",
    "<b>Registration Status:</b> Bot Started (Not Yet Mapped to an ESM Employee)",
    `<b>Telegram ID:</b> <code>${escapeHtml(telegramId)}</code>`,
    "",
    "Your Telegram ID does not currently match a configured ESM employee profile. Please share your Telegram ID above with your ESM administrator so your account can be mapped.",
    "",
    "Use /me to check your status at any time or /help for more details.",
  ].join("\n");

  await ctx.reply(unmatchedMessage, { parse_mode: "HTML" });
}