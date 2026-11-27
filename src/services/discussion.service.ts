import type { Bot } from "grammy";
import { getDeveloperGroupId } from "../config/developer-groups.js";
import {
  getDiscussionByCaseId,
  markDiscussionClosed,
  markDiscussionReopened,
  saveDiscussionMapping,
} from "../storage/discussion.store.js";
import type {
  CloseDiscussionRequest,
  CloseDiscussionResponse,
  OpenDiscussionRequest,
  OpenDiscussionResponse,
  UpdateDiscussionRequest,
  UpdateDiscussionResponse,
} from "../types/discussion.types.js";
import { AppError } from "../utils/errors.js";
import {
  formatCaseClosureMessage,
  formatCaseOpeningMessage,
  formatCaseReopenedMessage,
  formatCaseUpdateMessage,
} from "../utils/format-message.js";
import { logger } from "../utils/logger.js";
import { ensureDiscussionParticipants } from "./invitation.service.js";
import {
  buildTelegramBotUrl,
  buildTelegramTopicUrl,
  closeForumTopic,
  createForumTopic,
  reopenForumTopic,
  sendTopicMessage,
} from "./telegram.service.js";

const inFlightOpenLocks = new Map<string, Promise<OpenDiscussionResponse>>();

async function executeOpenDiscussion(
  bot: Bot,
  payload: OpenDiscussionRequest,
  botUsername?: string
): Promise<OpenDiscussionResponse> {
  const existing = getDiscussionByCaseId(payload.caseId);
  if (existing) {
    let currentRecord = existing;
    let message = "Existing discussion topic reused.";

    if (existing.status === "CLOSED") {
      await reopenForumTopic(bot, existing.groupId, existing.messageThreadId);
      currentRecord = markDiscussionReopened(existing.caseId) ?? {
        ...existing,
        status: "OPEN",
        closedAt: null,
      };
      await sendTopicMessage(
        bot,
        currentRecord.groupId,
        currentRecord.messageThreadId,
        formatCaseReopenedMessage(currentRecord.caseNumber, payload.status)
      );
      message = "Closed discussion topic reopened.";
      logger.info("Reopened existing closed Telegram discussion topic", {
        caseId: currentRecord.caseId,
        caseNumber: currentRecord.caseNumber,
        groupId: currentRecord.groupId,
        messageThreadId: currentRecord.messageThreadId,
      });
    } else {
      logger.info("Reusing existing Telegram discussion topic for case", {
        caseId: existing.caseId,
        caseNumber: existing.caseNumber,
        groupId: existing.groupId,
        messageThreadId: existing.messageThreadId,
        status: existing.status,
      });
    }

    const participants = await ensureDiscussionParticipants(bot, {
      groupId: currentRecord.groupId,
      payload,
      botUsername,
    });

    return {
      success: true,
      existing: true,
      caseId: currentRecord.caseId,
      caseNumber: currentRecord.caseNumber,
      groupId: currentRecord.groupId,
      messageThreadId: currentRecord.messageThreadId,
      status: currentRecord.status,
      topicUrl: buildTelegramTopicUrl(
        currentRecord.groupId,
        currentRecord.messageThreadId
      ),
      botUrl: buildTelegramBotUrl(botUsername),
      message,
      participants,
    };
  }

  const groupId = getDeveloperGroupId(payload.developer.employeeId);
  if (!groupId) {
    throw new AppError(
      422,
      "No unified Telegram discussion group is configured. Set DISCUSSION_GROUP_ID or DEVELOPER_GROUP_ID in .env.",
      "DEVELOPER_GROUP_NOT_CONFIGURED"
    );
  }

  const topic = await createForumTopic(bot, groupId, payload.caseNumber);

  const saved = saveDiscussionMapping({
    caseId: payload.caseId,
    caseNumber: payload.caseNumber,
    developerId: payload.developer.employeeId,
    groupId,
    messageThreadId: topic.messageThreadId,
  });

  const openingHtml = formatCaseOpeningMessage(payload);

  try {
    await sendTopicMessage(bot, groupId, topic.messageThreadId, openingHtml);
  } catch (sendError) {
    logger.error(
      "Forum topic was created and mapped, but posting the opening case message failed",
      {
        caseId: saved.caseId,
        caseNumber: saved.caseNumber,
        groupId: saved.groupId,
        messageThreadId: saved.messageThreadId,
        error: sendError,
      }
    );
    throw new AppError(
      502,
      "Telegram topic was created and mapped, but sending the opening case message failed.",
      "TOPIC_MESSAGE_SEND_FAILED"
    );
  }

  const participants = await ensureDiscussionParticipants(bot, {
    groupId: saved.groupId,
    payload,
    botUsername,
  });

  logger.info("Created Telegram discussion topic and posted case details", {
    caseId: saved.caseId,
    caseNumber: saved.caseNumber,
    developerId: saved.developerId,
    groupId: saved.groupId,
    messageThreadId: saved.messageThreadId,
    participantActions: participants.map((p) => ({
      employeeId: p.employeeId,
      action: p.action,
      membershipStatus: p.membershipStatus,
    })),
  });

  return {
    success: true,
    existing: false,
    caseId: saved.caseId,
    caseNumber: saved.caseNumber,
    groupId: saved.groupId,
    messageThreadId: saved.messageThreadId,
    status: saved.status,
    topicUrl: buildTelegramTopicUrl(saved.groupId, saved.messageThreadId),
    botUrl: buildTelegramBotUrl(botUsername),
    message: "Discussion created successfully.",
    participants,
  };
}

export async function openDiscussion(
  bot: Bot,
  payload: OpenDiscussionRequest,
  botUsername?: string
): Promise<OpenDiscussionResponse> {
  const lockKey = payload.caseId.trim();
  const existingLock = inFlightOpenLocks.get(lockKey);
  if (existingLock) {
    logger.info("Coalescing concurrent open-discussion request", {
      caseId: lockKey,
    });
    return existingLock;
  }

  const operation = executeOpenDiscussion(bot, payload, botUsername).finally(
    () => {
      inFlightOpenLocks.delete(lockKey);
    }
  );

  inFlightOpenLocks.set(lockKey, operation);
  return operation;
}

export async function updateDiscussion(
  bot: Bot,
  payload: UpdateDiscussionRequest
): Promise<UpdateDiscussionResponse> {
  const existing = getDiscussionByCaseId(payload.caseId);
  if (!existing) {
    logger.info("Skipping discussion update: no Telegram topic exists for case", {
      caseId: payload.caseId,
    });
    return {
      success: true,
      found: false,
      caseId: payload.caseId,
      message: "No Telegram discussion exists for this case.",
    };
  }

  let currentRecord = existing;
  let reopened = false;

  if (existing.status === "CLOSED") {
    await reopenForumTopic(bot, existing.groupId, existing.messageThreadId);
    currentRecord = markDiscussionReopened(existing.caseId) ?? {
      ...existing,
      status: "OPEN",
      closedAt: null,
    };
    reopened = true;
  }

  const caseNumber = payload.caseNumber || currentRecord.caseNumber;
  const updateHtml = formatCaseUpdateMessage(payload, caseNumber);

  await sendTopicMessage(
    bot,
    currentRecord.groupId,
    currentRecord.messageThreadId,
    updateHtml
  );

  logger.info("Posted case update to Telegram discussion topic", {
    caseId: currentRecord.caseId,
    caseNumber,
    groupId: currentRecord.groupId,
    messageThreadId: currentRecord.messageThreadId,
    previousStatus: payload.previousStatus ?? null,
    currentStatus: payload.currentStatus ?? null,
    reopened,
  });

  return {
    success: true,
    found: true,
    reopened,
    caseId: currentRecord.caseId,
    caseNumber,
    groupId: currentRecord.groupId,
    messageThreadId: currentRecord.messageThreadId,
    status: currentRecord.status,
    topicUrl: buildTelegramTopicUrl(
      currentRecord.groupId,
      currentRecord.messageThreadId
    ),
    message: reopened
      ? "Discussion topic reopened and case update posted."
      : "Case update posted to discussion topic.",
  };
}

export async function closeDiscussion(
  bot: Bot,
  payload: CloseDiscussionRequest
): Promise<CloseDiscussionResponse> {
  const existing = getDiscussionByCaseId(payload.caseId);
  if (!existing) {
    logger.info("Skipping discussion closure: no Telegram topic exists for case", {
      caseId: payload.caseId,
    });
    return {
      success: true,
      found: false,
      caseId: payload.caseId,
      message: "No Telegram discussion exists for this case.",
    };
  }

  if (existing.status === "CLOSED") {
    await closeForumTopic(bot, existing.groupId, existing.messageThreadId);
    return {
      success: true,
      found: true,
      alreadyClosed: true,
      caseId: existing.caseId,
      caseNumber: existing.caseNumber,
      groupId: existing.groupId,
      messageThreadId: existing.messageThreadId,
      status: existing.status,
      closedAt: existing.closedAt,
      message: "Discussion topic is already closed.",
    };
  }

  const caseNumber = payload.caseNumber || existing.caseNumber;
  const closureHtml = formatCaseClosureMessage(payload, caseNumber);

  await sendTopicMessage(
    bot,
    existing.groupId,
    existing.messageThreadId,
    closureHtml
  );

  await closeForumTopic(bot, existing.groupId, existing.messageThreadId);

  const closedAt = new Date().toISOString();
  const updated = markDiscussionClosed(existing.caseId, closedAt) ?? {
    ...existing,
    status: "CLOSED" as const,
    closedAt,
  };

  logger.info("Closed Telegram discussion topic and preserved history", {
    caseId: updated.caseId,
    caseNumber: updated.caseNumber,
    groupId: updated.groupId,
    messageThreadId: updated.messageThreadId,
    finalStatus: payload.finalStatus ?? null,
    closedAt: updated.closedAt,
  });

  return {
    success: true,
    found: true,
    alreadyClosed: false,
    caseId: updated.caseId,
    caseNumber: updated.caseNumber,
    groupId: updated.groupId,
    messageThreadId: updated.messageThreadId,
    status: updated.status,
    closedAt: updated.closedAt,
    message: "Discussion closed successfully. Conversation history preserved.",
  };
}