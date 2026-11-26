import type { Bot } from "grammy";
import { getDeveloperGroupId, getDeveloperGroups } from "../config/developer-groups.js";
import { findEmployeeByTelegramId } from "../config/employees.js";
import {
  findActiveInvitation,
  findInvitationByLink,
  updateInvitationStatus,
  upsertMembership,
} from "../storage/membership.store.js";
import type { MembershipStatus } from "../types/discussion.types.js";
import { escapeHtml } from "../utils/format-message.js";
import { logger } from "../utils/logger.js";
import {
  checkGroupMembership,
  notifyAdministrator,
} from "./telegram.service.js";

function isManagedDeveloperGroup(groupId: string): boolean {
  const configuredGroupIds = Object.values(getDeveloperGroups()).filter(
    (id): id is string => Boolean(id)
  );
  return configuredGroupIds.includes(groupId.trim());
}

export async function processJoinRequest(
  bot: Bot,
  params: {
    groupId: string;
    groupTitle?: string;
    telegramUserId: number;
    username?: string;
    fullName: string;
    inviteLink?: string;
  }
): Promise<void> {
  const groupId = params.groupId.trim();
  const telegramIdStr = String(params.telegramUserId);
  const groupLabel = params.groupTitle || groupId;

  if (!isManagedDeveloperGroup(groupId)) {
    logger.warn("Received chat_join_request for unmanaged group; ignoring", {
      groupId,
      telegramUserId: telegramIdStr,
    });
    return;
  }

  const employee = findEmployeeByTelegramId(telegramIdStr);
  if (!employee) {
    logger.warn("Declining join request from unknown Telegram user", {
      groupId,
      telegramUserId: telegramIdStr,
      username: params.username ?? null,
    });

    await bot.api.declineChatJoinRequest(groupId, params.telegramUserId);

    await notifyAdministrator(
      bot,
      [
        "🚫 <b>Join Request Declined (Unknown Account)</b>",
        "",
        `<b>Group:</b> ${escapeHtml(groupLabel)} (<code>${escapeHtml(groupId)}</code>)`,
        `<b>Telegram ID:</b> <code>${escapeHtml(telegramIdStr)}</code>`,
        `<b>User:</b> ${escapeHtml(params.fullName)}${
          params.username ? ` (@${escapeHtml(params.username)})` : ""
        }`,
        "<b>Reason:</b> Telegram account is not mapped to any configured ESM employee.",
      ].join("\n")
    );
    return;
  }

  const ownsGroup = getDeveloperGroupId(employee.employeeId) === groupId;
  const isAdmin = employee.role === "ADMIN";
  const activeInvite = findActiveInvitation(employee.employeeId, groupId);
  const linkRecord = params.inviteLink
    ? findInvitationByLink(params.inviteLink)
    : undefined;

  const linkBelongsToAnotherEmployee =
    Boolean(linkRecord) &&
    (linkRecord!.employeeId !== employee.employeeId ||
      linkRecord!.groupId !== groupId);

  const isAuthorized =
    !linkBelongsToAnotherEmployee &&
    (ownsGroup || isAdmin || Boolean(activeInvite));

  if (!isAuthorized) {
    logger.warn("Declining unauthorized employee join request", {
      groupId,
      employeeId: employee.employeeId,
      telegramUserId: telegramIdStr,
      linkBelongsToAnotherEmployee,
    });

    await bot.api.declineChatJoinRequest(groupId, params.telegramUserId);

    await notifyAdministrator(
      bot,
      [
        "🚫 <b>Join Request Declined (Unauthorized)</b>",
        "",
        `<b>Group:</b> ${escapeHtml(groupLabel)} (<code>${escapeHtml(groupId)}</code>)`,
        `<b>Employee:</b> ${escapeHtml(employee.name)} (<code>${escapeHtml(employee.employeeId)}</code>)`,
        `<b>Role:</b> ${escapeHtml(employee.role)}`,
        `<b>Telegram ID:</b> <code>${escapeHtml(telegramIdStr)}</code>`,
        "<b>Reason:</b> Employee does not have a valid pending invitation for this developer group.",
      ].join("\n")
    );
    return;
  }

  upsertMembership({
    employeeId: employee.employeeId,
    telegramId: telegramIdStr,
    groupId,
    status: "PENDING_APPROVAL",
  });

  await bot.api.approveChatJoinRequest(groupId, params.telegramUserId);

  if (activeInvite) {
    updateInvitationStatus(activeInvite.id, "APPROVED");
  }
  if (linkRecord && linkRecord.id !== activeInvite?.id) {
    updateInvitationStatus(linkRecord.id, "APPROVED");
  }

  let confirmedStatus: MembershipStatus = "PENDING_APPROVAL";
  try {
    const verified = await checkGroupMembership(
      bot,
      groupId,
      params.telegramUserId
    );
    if (verified.isMember) {
      confirmedStatus = "JOINED";
    }
  } catch (verifyError) {
    logger.warn("Unable to immediately re-verify membership after approval", {
      employeeId: employee.employeeId,
      groupId,
      error: verifyError,
    });
  }

  upsertMembership({
    employeeId: employee.employeeId,
    telegramId: telegramIdStr,
    groupId,
    status: confirmedStatus,
  });

  logger.info("Approved authorized employee join request", {
    groupId,
    employeeId: employee.employeeId,
    role: employee.role,
    telegramUserId: telegramIdStr,
    membershipStatus: confirmedStatus,
  });

  try {
    await bot.api.sendMessage(
      params.telegramUserId,
      [
        `✅ <b>Access Approved</b>`,
        "",
        `Your request to join <b>${escapeHtml(groupLabel)}</b> has been verified and approved.`,
        "You can now participate directly inside the assigned ESM case topic.",
      ].join("\n"),
      { parse_mode: "HTML" }
    );
  } catch (dmError) {
    logger.warn("Could not send approval confirmation DM to employee", {
      employeeId: employee.employeeId,
      error: dmError,
    });
  }

  await notifyAdministrator(
    bot,
    [
      "✅ <b>Join Request Approved</b>",
      "",
      `<b>Group:</b> ${escapeHtml(groupLabel)} (<code>${escapeHtml(groupId)}</code>)`,
      `<b>Employee:</b> ${escapeHtml(employee.name)} (<code>${escapeHtml(employee.employeeId)}</code>)`,
      `<b>Role:</b> ${escapeHtml(employee.role)}`,
      `<b>Telegram ID:</b> <code>${escapeHtml(telegramIdStr)}</code>`,
      `<b>Membership State:</b> ${escapeHtml(confirmedStatus)}`,
    ].join("\n")
  );
}

export function processChatMemberUpdate(params: {
  groupId: string;
  telegramUserId: number;
  telegramStatus: string;
  isRestrictedMember?: boolean;
}): void {
  const groupId = params.groupId.trim();
  if (!isManagedDeveloperGroup(groupId)) {
    return;
  }

  const telegramIdStr = String(params.telegramUserId);
  const employee = findEmployeeByTelegramId(telegramIdStr);
  if (!employee) {
    return;
  }

  let mappedStatus: MembershipStatus | null = null;
  if (
    params.telegramStatus === "creator" ||
    params.telegramStatus === "administrator" ||
    params.telegramStatus === "member" ||
    (params.telegramStatus === "restricted" && params.isRestrictedMember)
  ) {
    mappedStatus = "JOINED";
  } else if (params.telegramStatus === "left") {
    mappedStatus = "LEFT";
  } else if (params.telegramStatus === "kicked") {
    mappedStatus = "REVOKED";
  }

  if (!mappedStatus) {
    return;
  }

  upsertMembership({
    employeeId: employee.employeeId,
    telegramId: telegramIdStr,
    groupId,
    status: mappedStatus,
  });

  logger.info("Updated membership state from Telegram chat_member update", {
    groupId,
    employeeId: employee.employeeId,
    telegramUserId: telegramIdStr,
    telegramStatus: params.telegramStatus,
    membershipStatus: mappedStatus,
  });
}