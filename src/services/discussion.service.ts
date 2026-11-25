import type { Bot } from "grammy";
import { getDeveloperGroupId } from "../config/developer-groups.js";
import {
  getDiscussionByCaseId,
  saveDiscussionMapping,
} from "../storage/discussion.store.js";
import type {
  OpenDiscussionRequest,
  OpenDiscussionResponse,
} from "../types/discussion.types.js";
import { AppError } from "../utils/errors.js";
import { formatCaseOpeningMessage } from "../utils/format-message.js";
import { logger } from "../utils/logger.js";
import { createForumTopic, sendTopicMessage } from "./telegram.service.js";

const inFlightOpenLocks = new Map<string, Promise<OpenDiscussionResponse>>();

async function executeOpenDiscussion(
  bot: Bot,
  payload: OpenDiscussionRequest
): Promise<OpenDiscussionResponse> {
  const existing = getDiscussionByCaseId(payload.caseId);
  if (existing) {
    logger.info("Reusing existing Telegram discussion topic for case", {
      caseId: existing.caseId,
      caseNumber: existing.caseNumber,
      groupId: existing.groupId,
      messageThreadId: existing.messageThreadId,
      status: existing.status,
    });

    return {
      success: true,
      existing: true,
      caseId: existing.caseId,
      caseNumber: existing.caseNumber,
      groupId: existing.groupId,
      messageThreadId: existing.messageThreadId,
      status: existing.status,
      message: "Existing discussion topic reused.",
    };
  }

  const groupId = getDeveloperGroupId(payload.developer.employeeId);
  if (!groupId) {
    throw new AppError(
      422,
      `No Telegram group is configured for developer "${payload.developer.employeeId}".`,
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

  logger.info("Created Telegram discussion topic and posted case details", {
    caseId: saved.caseId,
    caseNumber: saved.caseNumber,
    developerId: saved.developerId,
    groupId: saved.groupId,
    messageThreadId: saved.messageThreadId,
  });

  return {
    success: true,
    existing: false,
    caseId: saved.caseId,
    caseNumber: saved.caseNumber,
    groupId: saved.groupId,
    messageThreadId: saved.messageThreadId,
    status: saved.status,
    message: "Discussion created successfully.",
  };
}

export async function openDiscussion(
  bot: Bot,
  payload: OpenDiscussionRequest
): Promise<OpenDiscussionResponse> {
  const lockKey = payload.caseId.trim();
  const existingLock = inFlightOpenLocks.get(lockKey);
  if (existingLock) {
    logger.info("Coalescing concurrent open-discussion request", {
      caseId: lockKey,
    });
    return existingLock;
  }

  const operation = executeOpenDiscussion(bot, payload).finally(() => {
    inFlightOpenLocks.delete(lockKey);
  });

  inFlightOpenLocks.set(lockKey, operation);
  return operation;
}