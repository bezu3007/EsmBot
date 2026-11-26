import type { Bot, Context } from "grammy";
import { processChatMemberUpdate } from "../../services/membership.service.js";

export function registerMembershipHandler(bot: Bot): void {
  bot.on("chat_member", (ctx: Context) => {
    const update = ctx.chatMember;
    if (!update) {
      return;
    }

    const newMember = update.new_chat_member;
    processChatMemberUpdate({
      groupId: String(update.chat.id),
      telegramUserId: newMember.user.id,
      telegramStatus: newMember.status,
      isRestrictedMember:
        newMember.status === "restricted" ? newMember.is_member : undefined,
    });
  });
}