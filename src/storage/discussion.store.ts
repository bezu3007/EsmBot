import fs from "node:fs";
import path from "node:path";
import type { DiscussionRecord } from "../types/discussion.types.js";
import { logger } from "../utils/logger.js";
import { getDatabase } from "./database.js";

export interface CreateDiscussionInput {
  caseId: string;
  caseNumber: string;
  developerId: string;
  groupId: string;
  messageThreadId: number;
}

const RECOVERY_FILE_PATH = path.resolve(
  process.cwd(),
  "data",
  "pending-topic-recovery.jsonl"
);

function insertDiscussionRecord(record: DiscussionRecord): DiscussionRecord {
  const db = getDatabase();
  db.prepare(
    `INSERT INTO discussions (
      caseId, caseNumber, developerId, groupId, messageThreadId, status, createdAt, closedAt
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    record.caseId,
    record.caseNumber,
    record.developerId,
    record.groupId,
    record.messageThreadId,
    record.status,
    record.createdAt,
    record.closedAt
  );
  return record;
}

export function reconcilePendingRecoveries(): void {
  if (!fs.existsSync(RECOVERY_FILE_PATH)) {
    return;
  }

  try {
    const raw = fs.readFileSync(RECOVERY_FILE_PATH, "utf8").trim();
    if (!raw) {
      fs.unlinkSync(RECOVERY_FILE_PATH);
      return;
    }

    const lines = raw.split(/\r?\n/).filter(Boolean);
    const remaining: string[] = [];

    for (const line of lines) {
      try {
        const entry = JSON.parse(line) as DiscussionRecord;
        const existing = findDiscussionInDb(entry.caseId);
        if (!existing) {
          insertDiscussionRecord(entry);
          logger.info("Recovered orphaned case-to-topic mapping into SQLite", {
            caseId: entry.caseId,
            messageThreadId: entry.messageThreadId,
          });
        }
      } catch (err) {
        logger.error("Failed to reconcile pending discussion recovery entry", {
          error: err,
        });
        remaining.push(line);
      }
    }

    if (remaining.length === 0) {
      fs.unlinkSync(RECOVERY_FILE_PATH);
    } else {
      fs.writeFileSync(RECOVERY_FILE_PATH, `${remaining.join("\n")}\n`, "utf8");
    }
  } catch (err) {
    logger.error("Error reading pending topic recovery file", { error: err });
  }
}

function findDiscussionInDb(caseId: string): DiscussionRecord | undefined {
  const db = getDatabase();
  const row = db
    .prepare(
      `SELECT caseId, caseNumber, developerId, groupId, messageThreadId, status, createdAt, closedAt
       FROM discussions
       WHERE caseId = ?`
    )
    .get(caseId.trim()) as DiscussionRecord | undefined;

  return row;
}

export function getDiscussionByCaseId(
  caseId: string
): DiscussionRecord | undefined {
  reconcilePendingRecoveries();
  return findDiscussionInDb(caseId);
}

export function saveDiscussionMapping(
  input: CreateDiscussionInput
): DiscussionRecord {
  const record: DiscussionRecord = {
    caseId: input.caseId.trim(),
    caseNumber: input.caseNumber.trim(),
    developerId: input.developerId.trim(),
    groupId: input.groupId.trim(),
    messageThreadId: input.messageThreadId,
    status: "OPEN",
    createdAt: new Date().toISOString(),
    closedAt: null,
  };

  try {
    return insertDiscussionRecord(record);
  } catch (primaryError) {
    const existing = findDiscussionInDb(record.caseId);
    if (existing) {
      return existing;
    }

    logger.error(
      "SQLite persistence failed after Telegram topic creation; writing recovery journal entry",
      {
        caseId: record.caseId,
        caseNumber: record.caseNumber,
        groupId: record.groupId,
        messageThreadId: record.messageThreadId,
        error: primaryError,
      }
    );

    try {
      const recoveryDir = path.dirname(RECOVERY_FILE_PATH);
      if (!fs.existsSync(recoveryDir)) {
        fs.mkdirSync(recoveryDir, { recursive: true });
      }
      fs.appendFileSync(RECOVERY_FILE_PATH, `${JSON.stringify(record)}\n`, "utf8");
    } catch (journalError) {
      logger.error("Critical: failed to write topic recovery journal", {
        caseId: record.caseId,
        messageThreadId: record.messageThreadId,
        error: journalError,
      });
    }

    throw primaryError;
  }
}

export function markDiscussionClosed(
  caseId: string,
  closedAt = new Date().toISOString()
): DiscussionRecord | undefined {
  const db = getDatabase();
  db.prepare(
    `UPDATE discussions
     SET status = 'CLOSED', closedAt = ?
     WHERE caseId = ?`
  ).run(closedAt, caseId.trim());

  return findDiscussionInDb(caseId);
}

export function markDiscussionReopened(
  caseId: string
): DiscussionRecord | undefined {
  const db = getDatabase();
  db.prepare(
    `UPDATE discussions
     SET status = 'OPEN', closedAt = NULL
     WHERE caseId = ?`
  ).run(caseId.trim());

  return findDiscussionInDb(caseId);
}