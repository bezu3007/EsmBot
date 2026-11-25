import { createTelegramBot } from "../bot/bot.js";
import { getDeveloperGroups } from "../config/developer-groups.js";
import { loadEnv } from "../config/env.js";
import {
  createForumTopic,
  sendTopicMessage,
  verifyDeveloperGroup,
} from "../services/telegram.service.js";
import { escapeHtml } from "../utils/format-message.js";
import { logger } from "../utils/logger.js";

async function run(): Promise<void> {
  const shouldCreateTestTopic = process.argv.includes("--create-test-topic");
  const env = loadEnv();
  const bot = createTelegramBot(env.BOT_TOKEN);

  const me = await bot.api.getMe();
  logger.info("Connected to Telegram Bot API for group verification", {
    botId: me.id,
    username: me.username,
  });

  const configuredGroups = Object.entries(getDeveloperGroups()).filter(
    (entry): entry is [string, string] => Boolean(entry[1])
  );

  if (configuredGroups.length === 0) {
    logger.error(
      "No developer group IDs configured. Set DEVELOPER_GROUP_ID in .env before running group verification."
    );
    process.exit(1);
  }

  let hasFailures = false;

  for (const [developerId, groupId] of configuredGroups) {
    const verification = await verifyDeveloperGroup(bot, groupId, developerId);

    if (!verification.ok) {
      hasFailures = true;
      logger.error("Group verification failed", {
        developerId,
        groupId: verification.groupId,
        title: verification.title,
        chatType: verification.chatType,
        isForum: verification.isForum,
        botStatus: verification.botStatus,
        permissions: verification.permissions,
        missingRequirements: verification.missingRequirements,
      });
      continue;
    }

    logger.info("Group verification passed", {
      developerId,
      groupId: verification.groupId,
      title: verification.title,
      chatType: verification.chatType,
      isForum: verification.isForum,
      botStatus: verification.botStatus,
      permissions: verification.permissions,
    });

    if (shouldCreateTestTopic) {
      const timestamp = new Date().toISOString();
      const topicTitle = `ESM Phase 2 Test Topic (${timestamp.slice(0, 16)})`;
      const createdTopic = await createForumTopic(
        bot,
        verification.groupId,
        topicTitle
      );

      const testMessageHtml = [
        "<b>✅ ESM Phase 2 Verification Test</b>",
        "",
        `<b>Developer Employee ID:</b> <code>${escapeHtml(developerId)}</code>`,
        `<b>Group Title:</b> ${escapeHtml(verification.title ?? "Developer Group")}`,
        `<b>Group ID:</b> <code>${escapeHtml(verification.groupId)}</code>`,
        `<b>Topic Thread ID:</b> <code>${escapeHtml(createdTopic.messageThreadId)}</code>`,
        `<b>Verified At:</b> ${escapeHtml(timestamp)}`,
        "",
        "Forum topic creation and topic messaging are working properly.",
      ].join("\n");

      const sent = await sendTopicMessage(
        bot,
        verification.groupId,
        createdTopic.messageThreadId,
        testMessageHtml
      );

      logger.info("Created Phase 2 test topic and sent test message", {
        developerId,
        groupId: verification.groupId,
        topicName: createdTopic.name,
        messageThreadId: createdTopic.messageThreadId,
        messageId: sent.messageId,
      });
    }
  }

  if (hasFailures) {
    process.exit(1);
  }
}

run().catch((error) => {
  logger.error("Phase 2 group verification failed unexpectedly", { error });
  process.exit(1);
});