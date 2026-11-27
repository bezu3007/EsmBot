import type { Bot } from "grammy";
import {
  findEmployeeById,
  findEmployeeByPhone,
  isValidPersonalTelegramId,
  upsertDiscoveredEmployee,
  type EmployeeConfig,
} from "../config/employees.js";
import { getBotUser } from "../storage/bot-user.store.js";
import {
  createInvitationRecord,
  findActiveInvitation,
  findPendingStartInvitationsByEmployee,
  updateInvitationStatus,
  upsertMembership,
} from "../storage/membership.store.js";
import type {
  OpenDiscussionRequest,
  ParticipantSyncResult,
} from "../types/discussion.types.js";
import { escapeHtml } from "../utils/format-message.js";
import { logger } from "../utils/logger.js";
import {
  checkGroupMembership,
  createJoinRequestInviteLink,
} from "./telegram.service.js";

type ParticipantRole = "DEVELOPER" | "FC" | "REVIEWER" | "REQUESTER";

interface ParticipantInput {
  employeeId: string;
  name: string;
  role: ParticipantRole;
  phoneNumber?: string;
  telegramId?: string;
}

function collectParticipants(payload: OpenDiscussionRequest): ParticipantInput[] {
  const list: ParticipantInput[] = [];
  const seenEmployeeIds = new Set<string>();
  const seenTelegramIds = new Set<string>();

  const add = (
    employeeId: string | undefined,
    name: string | undefined,
    role: ParticipantRole,
    fallbackName: string,
    phoneNumber?: string,
    telegramId?: string
  ) => {
    const normalizedId = employeeId?.trim() || (phoneNumber ? `PHONE:${phoneNumber}` : undefined);
    if (!normalizedId && !telegramId) {
      return;
    }

    const idKey = normalizedId?.toUpperCase();
    if (idKey && seenEmployeeIds.has(idKey)) {
      return;
    }
    if (telegramId && seenTelegramIds.has(telegramId)) {
      return;
    }

    if (idKey) seenEmployeeIds.add(idKey);
    if (telegramId) seenTelegramIds.add(telegramId);

    list.push({
      employeeId: normalizedId || `TG:${telegramId}`,
      name: name?.trim() || fallbackName,
      role,
      phoneNumber,
      telegramId,
    });
  };

  add(
    payload.developer.employeeId,
    payload.developer.name,
    "DEVELOPER",
    "Assigned Developer",
    payload.developer.phoneNumber,
    payload.developer.telegramId
  );
  add(
    payload.functionalConsultant?.employeeId,
    payload.functionalConsultant?.name,
    "FC",
    "Functional Consultant",
    payload.functionalConsultant?.phoneNumber,
    payload.functionalConsultant?.telegramId
  );
  add(
    payload.reviewer?.employeeId,
    payload.reviewer?.name,
    "REVIEWER",
    "Reviewer",
    payload.reviewer?.phoneNumber,
    payload.reviewer?.telegramId
  );
  add(
    payload.requestedBy?.employeeId,
    payload.requestedBy?.name,
    "REQUESTER",
    "Requester",
    payload.requestedBy?.phoneNumber,
    payload.requestedBy?.telegramId
  );

  return list;
}

function resolveParticipantEmployee(
  participant: ParticipantInput
): EmployeeConfig | undefined {
  const validPayloadTgId = isValidPersonalTelegramId(participant.telegramId);
  const phoneMatch = findEmployeeByPhone(participant.phoneNumber);
  const idMatch = findEmployeeById(participant.employeeId);

  const resolvedTelegramId =
    validPayloadTgId ?? phoneMatch?.telegramId ?? idMatch?.telegramId;

  if (!resolvedTelegramId) {
    return undefined;
  }

  const resolvedName =
    participant.name || phoneMatch?.name || idMatch?.name || participant.employeeId;

  upsertDiscoveredEmployee({
    employeeId: participant.employeeId,
    name: resolvedName,
    role: participant.role,
    phoneNumber: participant.phoneNumber ?? phoneMatch?.phoneNumber,
    telegramId: resolvedTelegramId,
  });

  return {
    employeeId: participant.employeeId,
    name: resolvedName,
    role: participant.role,
    telegramId: resolvedTelegramId,
    phoneNumber: participant.phoneNumber ?? phoneMatch?.phoneNumber,
    source: validPayloadTgId
      ? "directory"
      : phoneMatch?.source ?? idMatch?.source ?? "env",
  };
}

function buildBotStartInstruction(
  name: string,
  employeeId: string,
  botUsername?: string
): string {
  const botRef = botUsername ? `@${botUsername}` : "the ESM Telegram bot";
  return `Ask ${name} (${employeeId}) to open ${botRef} in Telegram and send /start so their invitation link can be delivered.`;
}

function isBotCannotInitiateError(error: unknown): boolean {
  const message = error instanceof Error ? error.message.toLowerCase() : "";
  return (
    message.includes("bot can't initiate conversation") ||
    message.includes("bot was blocked by the user") ||
    message.includes("chat not found") ||
    message.includes("user is deactivated")
  );
}

async function sendInviteDm(
  bot: Bot,
  telegramId: string,
  params: {
    employeeName: string;
    caseNumber?: string;
    inviteLink: string;
  }
): Promise<void> {
  const lines = [
    `📩 <b>ESM Group Invitation</b>`,
    "",
    `Hello ${escapeHtml(params.employeeName)}, you have been invited to join the ESM discussion group${
      params.caseNumber ? ` for case <b>${escapeHtml(params.caseNumber)}</b>` : ""
    }.`,
    "",
    `<b>Invitation Link:</b> ${escapeHtml(params.inviteLink)}`,
    "",
    "Please open the link above and tap <b>Request to Join</b>. Once submitted, this bot will verify your ESM employee identity and approve your access automatically.",
  ];

  await bot.api.sendMessage(Number(telegramId), lines.join("\n"), {
    parse_mode: "HTML",
  });
}

async function inviteSingleEmployee(
  bot: Bot,
  params: {
    employee: EmployeeConfig;
    displayName: string;
    role: ParticipantRole;
    groupId: string;
    caseNumber: string;
    botUsername?: string;
  }
): Promise<ParticipantSyncResult> {
  const { employee, displayName, role, groupId, caseNumber, botUsername } =
    params;

  if (!employee.telegramId) {
    return {
      employeeId: employee.employeeId,
      name: displayName,
      role,
      telegramIdMapped: false,
      membershipStatus: "NOT_INVITED",
      action: "UNMAPPED_TELEGRAM_ID",
      instruction: `No Telegram ID is configured for ${displayName} (${employee.employeeId}).`,
    };
  }

  const telegramId = employee.telegramId;
  const membership = await checkGroupMembership(bot, groupId, telegramId);

  if (membership.isMember) {
    upsertMembership({
      employeeId: employee.employeeId,
      telegramId,
      groupId,
      status: "JOINED",
    });

    return {
      employeeId: employee.employeeId,
      name: displayName,
      role,
      telegramIdMapped: true,
      membershipStatus: "JOINED",
      action: "ALREADY_MEMBER",
    };
  }

  const botUser = getBotUser(telegramId);
  const existingInvite = findActiveInvitation(employee.employeeId, groupId);

  if (!botUser) {
    if (!existingInvite) {
      createInvitationRecord({
        employeeId: employee.employeeId,
        telegramId,
        groupId,
        inviteLink: null,
        status: "AWAITING_BOT_START",
      });
    }

    upsertMembership({
      employeeId: employee.employeeId,
      telegramId,
      groupId,
      status: "NOT_INVITED",
    });

    logger.info("Participant has not started the bot yet; awaiting /start", {
      employeeId: employee.employeeId,
      telegramId,
      groupId,
      caseNumber,
    });

    return {
      employeeId: employee.employeeId,
      name: displayName,
      role,
      telegramIdMapped: true,
      membershipStatus: "NOT_INVITED",
      action: "REQUIRES_BOT_START",
      instruction: buildBotStartInstruction(
        displayName,
        employee.employeeId,
        botUsername
      ),
    };
  }

  let inviteLink: string;
  let reused = false;

  if (existingInvite?.status === "INVITED" && existingInvite.inviteLink) {
    inviteLink = existingInvite.inviteLink;
    reused = true;
  } else {
    inviteLink = await createJoinRequestInviteLink(
      bot,
      groupId,
      `ESM-${employee.employeeId}-${caseNumber}`
    );

    if (existingInvite && existingInvite.status === "AWAITING_BOT_START") {
      updateInvitationStatus(existingInvite.id, "INVITED", inviteLink);
    } else {
      createInvitationRecord({
        employeeId: employee.employeeId,
        telegramId,
        groupId,
        inviteLink,
        status: "INVITED",
      });
    }
  }

  try {
    await sendInviteDm(bot, telegramId, {
      employeeName: displayName,
      caseNumber,
      inviteLink,
    });
  } catch (dmError) {
    if (isBotCannotInitiateError(dmError)) {
      logger.warn("Cannot send private DM yet; user must press /start", {
        employeeId: employee.employeeId,
        telegramId,
        groupId,
      });

      const active = findActiveInvitation(employee.employeeId, groupId);
      if (active) {
        updateInvitationStatus(active.id, "AWAITING_BOT_START", null);
      }

      upsertMembership({
        employeeId: employee.employeeId,
        telegramId,
        groupId,
        status: "NOT_INVITED",
      });

      return {
        employeeId: employee.employeeId,
        name: displayName,
        role,
        telegramIdMapped: true,
        membershipStatus: "NOT_INVITED",
        action: "REQUIRES_BOT_START",
        instruction: buildBotStartInstruction(
          displayName,
          employee.employeeId,
          botUsername
        ),
      };
    }

    throw dmError;
  }

  upsertMembership({
    employeeId: employee.employeeId,
    telegramId,
    groupId,
    status: "INVITED",
  });

  logger.info("Sent join-request invitation link to participant", {
    employeeId: employee.employeeId,
    telegramId,
    groupId,
    caseNumber,
    reused,
  });

  return {
    employeeId: employee.employeeId,
    name: displayName,
    role,
    telegramIdMapped: true,
    membershipStatus: "INVITED",
    action: reused ? "INVITE_REUSED" : "INVITED",
    instruction:
      "Invitation sent via Telegram DM. Participant must tap Request to Join for automated verification.",
  };
}

export async function ensureDiscussionParticipants(
  bot: Bot,
  params: {
    groupId: string;
    payload: OpenDiscussionRequest;
    botUsername?: string;
  }
): Promise<ParticipantSyncResult[]> {
  const participants = collectParticipants(params.payload);
  const results: ParticipantSyncResult[] = [];
  const seenTelegramIds = new Set<string>();

  for (const participant of participants) {
    const mappedEmployee = resolveParticipantEmployee(participant);
    if (!mappedEmployee || !mappedEmployee.telegramId) {
      logger.warn("No Telegram ID mapped for case participant", {
        employeeId: participant.employeeId,
        role: participant.role,
      });

      results.push({
        employeeId: participant.employeeId,
        name: participant.name,
        role: participant.role,
        telegramIdMapped: false,
        membershipStatus: "NOT_INVITED",
        action: "UNMAPPED_TELEGRAM_ID",
        instruction: `No Telegram ID is mapped for ${participant.name} (${participant.employeeId}).`,
      });
      continue;
    }

    if (seenTelegramIds.has(mappedEmployee.telegramId)) {
      continue;
    }
    seenTelegramIds.add(mappedEmployee.telegramId);

    try {
      const syncResult = await inviteSingleEmployee(bot, {
        employee: mappedEmployee,
        displayName: participant.name || mappedEmployee.name,
        role: participant.role,
        groupId: params.groupId,
        caseNumber: params.payload.caseNumber,
        botUsername: params.botUsername,
      });
      results.push(syncResult);
    } catch (error) {
      logger.error("Failed checking or inviting discussion participant", {
        employeeId: participant.employeeId,
        groupId: params.groupId,
        error,
      });
      results.push({
        employeeId: participant.employeeId,
        name: participant.name,
        role: participant.role,
        telegramIdMapped: true,
        membershipStatus: "NOT_INVITED",
        action: "CHECK_FAILED",
        instruction:
          "Failed to verify group membership or deliver invitation.",
      });
    }
  }

  return results;
}

export async function fulfillPendingInvitationsForEmployee(
  bot: Bot,
  employee: EmployeeConfig
): Promise<number> {
  if (!employee.telegramId) {
    return 0;
  }

  const pendingInvites = findPendingStartInvitationsByEmployee(
    employee.employeeId
  );
  if (pendingInvites.length === 0) {
    return 0;
  }

  let sentCount = 0;
  const seenGroups = new Set<string>();

  for (const invite of pendingInvites) {
    if (seenGroups.has(invite.groupId)) {
      updateInvitationStatus(invite.id, "REVOKED");
      continue;
    }
    seenGroups.add(invite.groupId);

    try {
      const membership = await checkGroupMembership(
        bot,
        invite.groupId,
        employee.telegramId
      );

      if (membership.isMember) {
        updateInvitationStatus(invite.id, "APPROVED");
        upsertMembership({
          employeeId: employee.employeeId,
          telegramId: employee.telegramId,
          groupId: invite.groupId,
          status: "JOINED",
        });
        continue;
      }

      const inviteLink = await createJoinRequestInviteLink(
        bot,
        invite.groupId,
        `ESM-${employee.employeeId}`
      );

      updateInvitationStatus(invite.id, "INVITED", inviteLink);
      upsertMembership({
        employeeId: employee.employeeId,
        telegramId: employee.telegramId,
        groupId: invite.groupId,
        status: "INVITED",
      });

      await sendInviteDm(bot, employee.telegramId, {
        employeeName: employee.name,
        inviteLink,
      });

      sentCount += 1;
    } catch (error) {
      logger.error("Failed fulfilling pending invitation after /start", {
        employeeId: employee.employeeId,
        groupId: invite.groupId,
        error,
      });
    }
  }

  return sentCount;
}