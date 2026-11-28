import { getDatabase } from "./database.js";

export interface BotUserRecord {
  telegramId: string;
  username: string | null;
  firstName: string | null;
  lastName: string | null;
  startedAt: string;
  lastSeenAt: string;
}

export interface UpsertBotUserInput {
  telegramId: string | number;
  username?: string;
  firstName?: string;
  lastName?: string;
}

export function recordBotStart(input: UpsertBotUserInput): BotUserRecord {
  const db = getDatabase();
  const telegramId = String(input.telegramId).trim();
  const now = new Date().toISOString();

  const existing = getBotUser(telegramId);
  if (existing) {
    db.prepare(
      `UPDATE bot_users
       SET username = ?, firstName = ?, lastName = ?, lastSeenAt = ?
       WHERE telegramId = ?`
    ).run(
      input.username ?? null,
      input.firstName ?? null,
      input.lastName ?? null,
      now,
      telegramId
    );
  } else {
    db.prepare(
      `INSERT INTO bot_users (telegramId, username, firstName, lastName, startedAt, lastSeenAt)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(
      telegramId,
      input.username ?? null,
      input.firstName ?? null,
      input.lastName ?? null,
      now,
      now
    );
  }

  return getBotUser(telegramId)!;
}

export function getBotUser(
  telegramId: string | number
): BotUserRecord | undefined {
  const db = getDatabase();
  const row = db
    .prepare(
      `SELECT telegramId, username, firstName, lastName, startedAt, lastSeenAt
       FROM bot_users
       WHERE telegramId = ?`
    )
    .get(String(telegramId).trim()) as BotUserRecord | undefined;

  return row;
}

export function listBotUsers(limit = 100): BotUserRecord[] {
  const db = getDatabase();
  return db
    .prepare(
      `SELECT telegramId, username, firstName, lastName, startedAt, lastSeenAt
       FROM bot_users
       ORDER BY lastSeenAt DESC
       LIMIT ?`
    )
    .all(limit) as BotUserRecord[];
}