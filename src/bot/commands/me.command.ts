import type { CommandContext, Context } from "grammy";
import { findEmployeeByTelegramId } from "../../config/employees.js";
import { getBotUser } from "../../storage/bot-user.store.js";
import { escapeHtml } from "../../utils/format-message.js";
import { logger } from "../../utils/logger.js";

export async function handleMeCommand(
  ctx: CommandContext<Context>
): Promise<void> {
  if (!ctx.from) {
    return;
  }

  const telegramId = String(ctx.from.id);
  const matchedEmployee = findEmployeeByTelegramId(telegramId);
  const botUser = getBotUser(telegramId);

  let registrationStatus: string;
  if (matchedEmployee && botUser) {
    registrationStatus = "Registered & Matched";
  } else if (matchedEmployee && !botUser) {
    registrationStatus = "Matched (Run /start in private chat to enable DMs)";
  } else if (!matchedEmployee && botUser) {
    registrationStatus = "Bot Started (Not Mapped to ESM Employee)";
  } else {
    registrationStatus = "Unregistered (Run /start to register)";
  }

  logger.info("Processed /me command", {
    telegramId,
    matchedEmployeeId: matchedEmployee?.employeeId ?? null,
    botStarted: Boolean(botUser),
  });

  const message = [
    "<b>ESM Discussion Profile</b>",
    "",
    `<b>Telegram ID:</b> <code>${escapeHtml(telegramId)}</code>`,
    `<b>Employee Name:</b> ${escapeHtml(matchedEmployee?.name ?? "Not assigned")}`,
    `<b>ESM Employee ID:</b> ${
      matchedEmployee
        ? `<code>${escapeHtml(matchedEmployee.employeeId)}</code>`
        : "Not assigned"
    }`,
    `<b>Role:</b> ${escapeHtml(matchedEmployee?.role ?? "Unassigned")}`,
    `<b>Registration Status:</b> ${escapeHtml(registrationStatus)}`,
  ].join("\n");

  await ctx.reply(message, { parse_mode: "HTML" });
}
