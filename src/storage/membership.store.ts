import type {
  InvitationStatus,
  MembershipStatus,
} from "../types/discussion.types.js";
import { getDatabase } from "./database.js";

export interface MembershipRecord {
  employeeId: string;
  telegramId: string;
  groupId: string;
  status: MembershipStatus;
  lastUpdatedAt: string;
}

export interface InvitationRecord {
  id: number;
  employeeId: string;
  telegramId: string;
  groupId: string;
  inviteLink: string | null;
  status: InvitationStatus;
  createdAt: string;
}

export function upsertMembership(input: {
  employeeId: string;
  telegramId: string;
  groupId: string;
  status: MembershipStatus;
}): MembershipRecord {
  const db = getDatabase();
  const employeeId = input.employeeId.trim();
  const telegramId = input.telegramId.trim();
  const groupId = input.groupId.trim();
  const lastUpdatedAt = new Date().toISOString();

  db.prepare(
    `INSERT INTO memberships (employeeId, telegramId, groupId, status, lastUpdatedAt)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(employeeId, groupId) DO UPDATE SET
       telegramId = excluded.telegramId,
       status = excluded.status,
       lastUpdatedAt = excluded.lastUpdatedAt`
  ).run(employeeId, telegramId, groupId, input.status, lastUpdatedAt);

  return getMembership(employeeId, groupId)!;
}

export function getMembership(
  employeeId: string,
  groupId: string
): MembershipRecord | undefined {
  const db = getDatabase();
  return db
    .prepare(
      `SELECT employeeId, telegramId, groupId, status, lastUpdatedAt
       FROM memberships
       WHERE employeeId = ? AND groupId = ?`
    )
    .get(employeeId.trim(), groupId.trim()) as MembershipRecord | undefined;
}

export function createInvitationRecord(input: {
  employeeId: string;
  telegramId: string;
  groupId: string;
  inviteLink: string | null;
  status: InvitationStatus;
}): InvitationRecord {
  const db = getDatabase();
  const createdAt = new Date().toISOString();

  const result = db
    .prepare(
      `INSERT INTO invitations (employeeId, telegramId, groupId, inviteLink, status, createdAt)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(
      input.employeeId.trim(),
      input.telegramId.trim(),
      input.groupId.trim(),
      input.inviteLink,
      input.status,
      createdAt
    );

  return getInvitationById(Number(result.lastInsertRowid))!;
}

export function getInvitationById(id: number): InvitationRecord | undefined {
  const db = getDatabase();
  return db
    .prepare(
      `SELECT id, employeeId, telegramId, groupId, inviteLink, status, createdAt
       FROM invitations
       WHERE id = ?`
    )
    .get(id) as InvitationRecord | undefined;
}

export function updateInvitationStatus(
  id: number,
  status: InvitationStatus,
  inviteLink?: string | null
): void {
  const db = getDatabase();
  if (inviteLink !== undefined) {
    db.prepare(
      `UPDATE invitations SET status = ?, inviteLink = ? WHERE id = ?`
    ).run(status, inviteLink, id);
  } else {
    db.prepare(`UPDATE invitations SET status = ? WHERE id = ?`).run(
      status,
      id
    );
  }
}

export function findActiveInvitation(
  employeeId: string,
  groupId: string
): InvitationRecord | undefined {
  const db = getDatabase();
  return db
    .prepare(
      `SELECT id, employeeId, telegramId, groupId, inviteLink, status, createdAt
       FROM invitations
       WHERE employeeId = ? AND groupId = ? AND status IN ('INVITED', 'AWAITING_BOT_START')
       ORDER BY id DESC
       LIMIT 1`
    )
    .get(employeeId.trim(), groupId.trim()) as InvitationRecord | undefined;
}

export function findActiveInvitationByTelegramId(
  telegramId: string,
  groupId: string
): InvitationRecord | undefined {
  const db = getDatabase();
  return db
    .prepare(
      `SELECT id, employeeId, telegramId, groupId, inviteLink, status, createdAt
       FROM invitations
       WHERE telegramId = ? AND groupId = ? AND status IN ('INVITED', 'AWAITING_BOT_START')
       ORDER BY id DESC
       LIMIT 1`
    )
    .get(telegramId.trim(), groupId.trim()) as InvitationRecord | undefined;
}

export function findInvitationByLink(
  inviteLink: string
): InvitationRecord | undefined {
  const db = getDatabase();
  return db
    .prepare(
      `SELECT id, employeeId, telegramId, groupId, inviteLink, status, createdAt
       FROM invitations
       WHERE inviteLink = ?
       ORDER BY id DESC
       LIMIT 1`
    )
    .get(inviteLink.trim()) as InvitationRecord | undefined;
}

export function findPendingStartInvitationsByEmployee(
  employeeId: string,
  telegramId?: string
): InvitationRecord[] {
  const db = getDatabase();
  const cleanEmpId = employeeId.trim();
  const cleanTgId = telegramId?.trim();

  if (cleanTgId) {
    return db
      .prepare(
        `SELECT id, employeeId, telegramId, groupId, inviteLink, status, createdAt
         FROM invitations
         WHERE (employeeId = ? OR telegramId = ?) AND status = 'AWAITING_BOT_START'
         ORDER BY id ASC`
      )
      .all(cleanEmpId, cleanTgId) as InvitationRecord[];
  }

  return db
    .prepare(
      `SELECT id, employeeId, telegramId, groupId, inviteLink, status, createdAt
       FROM invitations
       WHERE employeeId = ? AND status = 'AWAITING_BOT_START'
       ORDER BY id ASC`
    )
    .all(cleanEmpId) as InvitationRecord[];
}

export function findActiveInvitationsByTelegramId(
  telegramId: string
): InvitationRecord[] {
  const db = getDatabase();
  return db
    .prepare(
      `SELECT id, employeeId, telegramId, groupId, inviteLink, status, createdAt
       FROM invitations
       WHERE telegramId = ? AND status IN ('INVITED', 'AWAITING_BOT_START')
       ORDER BY id DESC`
    )
    .all(telegramId.trim()) as InvitationRecord[];
}

export function revokePendingInvitationsForUser(
  telegramId: string,
  groupId: string
): number {
  const db = getDatabase();
  const result = db
    .prepare(
      `UPDATE invitations
       SET status = 'REVOKED'
       WHERE telegramId = ? AND groupId = ? AND status IN ('INVITED', 'AWAITING_BOT_START')`
    )
    .run(telegramId.trim(), groupId.trim());
  return result.changes;
}