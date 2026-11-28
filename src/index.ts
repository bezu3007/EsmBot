import type { Server } from "node:http";
import { createHttpServer } from "./api/server.js";
import { createTelegramBot } from "./bot/bot.js";
import { loadEnv } from "./config/env.js";
import { getMapperDiagnostics } from "./config/employees.js";
import { verifyConfiguredDeveloperGroups } from "./services/telegram.service.js";
import { closeDatabase, initDatabase } from "./storage/database.js";
import { reconcilePendingRecoveries } from "./storage/discussion.store.js";
import { logger } from "./utils/logger.js";

async function main(): Promise<void> {
  const env = loadEnv();

  initDatabase(env.DATABASE_PATH);
  reconcilePendingRecoveries();

  const mapperStatus = getMapperDiagnostics();
  if (!mapperStatus.mapperLoaded) {
    logger.warn(
      "esm_tg_mapper.json was not found; only .env employees and API-synced users will be recognized. Copy esm_tg_mapper.json into data/ or set TG_MAPPER_PATH."
    );
  }

  if (!env.API_KEY) {
    logger.warn(
      "API_KEY is not set in .env; /api/discussions/* endpoints will reject requests until API_KEY is configured."
    );
  }

  const bot = createTelegramBot(env.BOT_TOKEN);

  const me = await bot.api.getMe();
  logger.info("Connected to Telegram Bot API", {
    botId: me.id,
    username: me.username,
    firstName: me.first_name,
  });

  await verifyConfiguredDeveloperGroups(bot);

  await bot.api.setMyCommands([
    { command: "start", description: "Register your Telegram account for ESM discussions" },
    { command: "me", description: "View your Telegram ID and ESM employee mapping" },
    { command: "help", description: "Learn how ESM Telegram discussions work" },
  ]);

  const app = createHttpServer({
    bot,
    botUsername: me.username,
  });

  const httpServer: Server = await new Promise((resolve, reject) => {
    const server = app.listen(env.PORT, () => {
      logger.info("ESM Telegram bot HTTP API listening", {
        port: env.PORT,
      });
      resolve(server);
    });
    server.on("error", reject);
  });

  const shutdown = async (signal: string) => {
    logger.info("Shutting down ESM Telegram bot", { signal });
    try {
      await bot.stop();
    } catch (error) {
      logger.warn("Error stopping Telegram bot polling", { error });
    }
    await new Promise<void>((resolve) => {
      httpServer.close(() => resolve());
    });
    closeDatabase();
    process.exit(0);
  };

  process.once("SIGINT", () => void shutdown("SIGINT"));
  process.once("SIGTERM", () => void shutdown("SIGTERM"));

  if (env.DISABLE_POLLING) {
    logger.warn(
      "Telegram polling disabled (DISABLE_POLLING=true); HTTP API is running without getUpdates polling."
    );
    return;
  }

  try {
    await bot.start({
      allowed_updates: [
        "message",
        "callback_query",
        "chat_join_request",
        "chat_member",
      ],
      onStart: (botInfo) => {
        logger.info("ESM Telegram bot is polling for updates", {
          username: botInfo.username,
        });
      },
    });
  } catch (error) {
    const errorCode =
      typeof error === "object" && error !== null && "error_code" in error
        ? (error as { error_code?: number }).error_code
        : undefined;
    if (errorCode === 409) {
      logger.error(
        "Telegram 409 Conflict: another instance is already polling with this BOT_TOKEN (e.g., your deployed server). Use a separate local BOT_TOKEN, stop the other instance, or set DISABLE_POLLING=true for HTTP-only local testing.",
        { error }
      );
    }
    throw error;
  }
}

main().catch((error) => {
  logger.error("Fatal startup failure", { error });
  closeDatabase();
  process.exit(1);
});