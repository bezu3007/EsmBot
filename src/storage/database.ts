import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { logger } from "../utils/logger.js";

let dbInstance: Database.Database | null = null;

export function initDatabase(customPath?: string): Database.Database {
  if (dbInstance) {
    return dbInstance;
  }

  const dbPath = path.resolve(
    customPath || path.join(process.cwd(), "data", "esm-bot.sqlite")
  );
  const dataDir = path.dirname(dbPath);
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  const db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");

  db.exec(`
    CREATE TABLE IF NOT EXISTS bot_users (
      telegramId TEXT PRIMARY KEY,
      username TEXT,
      firstName TEXT,
      lastName TEXT,
      startedAt TEXT NOT NULL,
      lastSeenAt TEXT NOT NULL
    );
  `);

  dbInstance = db;
  logger.info("Local SQLite technical state initialized", { dbPath });
  return dbInstance;
}

export function getDatabase(): Database.Database {
  if (!dbInstance) {
    throw new Error("Database has not been initialized.");
  }
  return dbInstance;
}

export function closeDatabase(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}
