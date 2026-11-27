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

    CREATE TABLE IF NOT EXISTS discussions (
      caseId TEXT PRIMARY KEY,
      caseNumber TEXT NOT NULL,
      developerId TEXT NOT NULL,
      groupId TEXT NOT NULL,
      messageThreadId INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'OPEN',
      createdAt TEXT NOT NULL,
      closedAt TEXT
    );

    CREATE TABLE IF NOT EXISTS memberships (
      employeeId TEXT NOT NULL,
      telegramId TEXT NOT NULL,
      groupId TEXT NOT NULL,
      status TEXT NOT NULL,
      lastUpdatedAt TEXT NOT NULL,
      PRIMARY KEY (employeeId, groupId)
    );

    CREATE TABLE IF NOT EXISTS invitations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employeeId TEXT NOT NULL,
      telegramId TEXT NOT NULL,
      groupId TEXT NOT NULL,
      inviteLink TEXT,
      status TEXT NOT NULL,
      createdAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS employee_directory (
      employeeId TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      role TEXT NOT NULL,
      phoneNumber TEXT,
      telegramId TEXT NOT NULL,
      updatedAt TEXT NOT NULL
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