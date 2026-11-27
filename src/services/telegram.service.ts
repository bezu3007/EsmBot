import type { Bot } from "grammy";
import { getDeveloperGroups } from "../config/developer-groups.js";
import { logger } from "../utils/logger.js";

export interface GroupVerificationResult {
  ok: boolean;
  developerId?: string;
  groupId: string;
  title?: string;
  chatType?: string;
  isForum: boolean;
  botStatus?: string;
  permissions: {
    canManageTopics: boolean;
    canInviteUsers: boolean;
    canManageChat: boolean;
  };
  missingRequirements: string[];
  error?: string;
}

export interface CreatedForumTopic {
  messageThreadId: number;
  name: string;
}

export interface SentTopicMessage {
  messageId: number;
  messageThreadId: number;
}

export async function verifyDeveloperGroup(
  bot: Bot,
  groupId: string,
  developerId?: string
): Promise<GroupVerificationResult> {
  const normalizedGroupId = groupId.trim();
  const missingRequirements: string[] = [];

  if (!normalizedGroupId) {
    return {
      ok: false,
      developerId,
      groupId: normalizedGroupId,
      isForum: false,
      permissions: {
        canManageTopics: false,
        canInviteUsers: false,
        canManageChat: false,
      },
      missingRequirements: ["Group ID is empty."],
      error: "Group ID is empty.",
    };
  }

  try {
    const chat = await bot.api.getChat(normalizedGroupId);
    const title = "title" in chat ? chat.title : undefined;
    const isForum = chat.type === "supergroup" && chat.is_forum === true;

    if (chat.type !== "supergroup") {
      missingRequirements.push(
        `Chat type must be "supergroup" (got "${chat.type}").`
      );
    }

    if (!isForum) {
      missingRequirements.push(
        "Forum Topics are not enabled on this group. Enable Topics in Telegram group settings."
      );
    }

    const me = await bot.api.getMe();
    const member = await bot.api.getChatMember(normalizedGroupId, me.id);

    let canManageTopics = false;
    let canInviteUsers = false;
    let canManageChat = false;

    if (member.status === "creator") {
      canManageTopics = true;
      canInviteUsers = true;
      canManageChat = true;
    } else if (member.status === "administrator") {
      canManageTopics = member.can_manage_topics === true;
      canInviteUsers = member.can_invite_users === true;
      canManageChat = member.can_manage_chat === true;

      if (!canManageTopics) {
        missingRequirements.push(
          'Bot admin permission "Manage Topics" (can_manage_topics) is disabled.'
        );
      }
      if (!canInviteUsers) {
        missingRequirements.push(
          'Bot admin permission "Invite Users via Link" (can_invite_users) is disabled.'
        );
      }
    } else {
      missingRequirements.push(
        `Bot must be an Administrator in the group (current status: "${member.status}").`
      );
    }

    return {
      ok: missingRequirements.length === 0,
      developerId,
      groupId: String(chat.id),
      title,
      chatType: chat.type,
      isForum,
      botStatus: member.status,
      permissions: {
        canManageTopics,
        canInviteUsers,
        canManageChat,
      },
      missingRequirements,
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown Telegram API error";
    missingRequirements.push(`Failed to inspect group via Telegram API: ${message}`);
    return {
      ok: false,
      developerId,
      groupId: normalizedGroupId,
      isForum: false,
      permissions: {
        canManageTopics: false,
        canInviteUsers: false,
        canManageChat: false,
      },
      missingRequirements,
      error: message,
    };
  }
}

export async function verifyConfiguredDeveloperGroups(
  bot: Bot
): Promise<GroupVerificationResult[]> {
  const entries = Object.entries(getDeveloperGroups());
  const results: GroupVerificationResult[] = [];

  for (const [developerId, groupId] of entries) {
    if (!groupId) {
      logger.warn("Developer group ID is not configured yet", {
        developerId,
      });
      continue;
    }

    const result = await verifyDeveloperGroup(bot, groupId, developerId);
    results.push(result);

    if (result.ok) {
      logger.info("Verified developer Telegram group", {
        developerId,
        groupId: result.groupId,
        title: result.title,
        isForum: result.isForum,
        botStatus: result.botStatus,
        permissions: result.permissions,
      });
    } else {
      logger.warn("Developer Telegram group failed verification", {
        developerId,
        groupId: result.groupId,
        title: result.title,
        chatType: result.chatType,
        isForum: result.isForum,
        botStatus: result.botStatus,
        missingRequirements: result.missingRequirements,
      });
    }
  }

  return results;
}

export async function createForumTopic(
  bot: Bot,
  groupId: string,
  topicName: string
): Promise<CreatedForumTopic> {
  const normalizedName = topicName.trim().slice(0, 128);
  if (!normalizedName) {
    throw new Error("Forum topic name cannot be empty.");
  }

  const topic = await bot.api.createForumTopic(groupId, normalizedName);
  return {
    messageThreadId: topic.message_thread_id,
    name: topic.name,
  };
}

export async function sendTopicMessage(
  bot: Bot,
  groupId: string,
  messageThreadId: number,
  htmlText: string
): Promise<SentTopicMessage> {
  const sent = await bot.api.sendMessage(groupId, htmlText, {
    message_thread_id: messageThreadId,
    parse_mode: "HTML",
  });

  return {
    messageId: sent.message_id,
    messageThreadId,
  };
}

export interface GroupMembershipCheck {
  isMember: boolean;
  telegramStatus: string;
}

export async function checkGroupMembership(
  bot: Bot,
  groupId: string,
  telegramUserId: string | number
): Promise<GroupMembershipCheck> {
  const numericUserId = Number(telegramUserId);
  if (!Number.isInteger(numericUserId) || numericUserId <= 0) {
    throw new Error(`Invalid Telegram user ID: ${String(telegramUserId)}`);
  }

  try {
    const member = await bot.api.getChatMember(groupId, numericUserId);
    const isMember =
      member.status === "creator" ||
      member.status === "administrator" ||
      member.status === "member" ||
      (member.status === "restricted" && member.is_member === true);

    return {
      isMember,
      telegramStatus: member.status,
    };
  } catch (error) {
    const rawParts = [
      error instanceof Error ? error.message : "",
      typeof (error as { description?: unknown })?.description === "string"
        ? String((error as { description: string }).description)
        : "",
    ];
    const message = rawParts.join(" ").toLowerCase();

    if (
      message.includes("user not found") ||
      message.includes("participant_id_invalid") ||
      message.includes("member not found") ||
      message.includes("peer_id_invalid") ||
      message.includes("user_id_invalid") ||
      message.includes("invalid user_id") ||
      message.includes("user_not_participant") ||
      message.includes("user_deleted") ||
      message.includes("input_user_deactivated")
    ) {
      return {
        isMember: false,
        telegramStatus: "left",
      };
    }
    throw error;
  }
}

export async function createJoinRequestInviteLink(
  bot: Bot,
  groupId: string,
  label: string
): Promise<string> {
  const normalizedLabel = label.trim().slice(0, 32) || "ESM Case Invite";
  const result = await bot.api.createChatInviteLink(groupId, {
    creates_join_request: true,
    name: normalizedLabel,
  });
  return result.invite_link;
}

export async function notifyAdministrator(
  bot: Bot,
  htmlMessage: string
): Promise<void> {
  const adminTelegramId = process.env.ADMIN_TELEGRAM_ID?.trim();
  if (!adminTelegramId) {
    return;
  }

  const numericAdminId = Number(adminTelegramId);
  if (!Number.isInteger(numericAdminId) || numericAdminId <= 0) {
    logger.warn("ADMIN_TELEGRAM_ID is invalid; skipping admin notification");
    return;
  }

  try {
    await bot.api.sendMessage(numericAdminId, htmlMessage, {
      parse_mode: "HTML",
    });
  } catch (error) {
    logger.warn("Failed to notify administrator via Telegram DM", {
      adminTelegramId,
      error,
    });
  }
}

function isTopicNotModifiedError(error: unknown): boolean {
  const message = error instanceof Error ? error.message.toUpperCase() : "";
  return message.includes("TOPIC_NOT_MODIFIED");
}

export async function closeForumTopic(
  bot: Bot,
  groupId: string,
  messageThreadId: number
): Promise<void> {
  try {
    await bot.api.closeForumTopic(groupId, messageThreadId);
  } catch (error) {
    if (isTopicNotModifiedError(error)) {
      logger.info("Forum topic was already closed in Telegram", {
        groupId,
        messageThreadId,
      });
      return;
    }
    throw error;
  }
}

export async function reopenForumTopic(
  bot: Bot,
  groupId: string,
  messageThreadId: number
): Promise<void> {
  try {
    await bot.api.reopenForumTopic(groupId, messageThreadId);
  } catch (error) {
    if (isTopicNotModifiedError(error)) {
      logger.info("Forum topic was already open in Telegram", {
        groupId,
        messageThreadId,
      });
      return;
    }
    throw error;
  }
}

export function buildTelegramTopicUrl(
  groupId: string,
  messageThreadId: number
): string | undefined {
  const normalizedGroupId = groupId.trim();
  if (!Number.isInteger(messageThreadId) || messageThreadId <= 0) {
    return undefined;
  }

  if (/^-100\d+$/.test(normalizedGroupId)) {
    const internalChatId = normalizedGroupId.slice(4);
    return `https://t.me/c/${internalChatId}/${messageThreadId}`;
  }

  return undefined;
}

export function buildTelegramBotUrl(
  botUsername?: string,
  startParam?: string
): string | undefined {
  const candidate = botUsername?.trim() || process.env.BOT_USERNAME?.trim();
  const clean = candidate?.replace(/^@+/, "");
  if (!clean || !/^[A-Za-z0-9_]{3,64}$/.test(clean)) {
    return undefined;
  }

  const normalizedStart = startParam?.trim();
  if (normalizedStart && /^[A-Za-z0-9_-]{1,64}$/.test(normalizedStart)) {
    return `https://t.me/${clean}?start=${normalizedStart}`;
  }

  return `https://t.me/${clean}`;
}