import type {
  CloseDiscussionRequest,
  OpenDiscussionRequest,
  UpdateDiscussionRequest,
} from "../types/discussion.types.js";

export function escapeHtml(
  value: string | number | null | undefined
): string {
  if (value === null || value === undefined) {
    return "";
  }

  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatParticipant(
  participant: { employeeId?: string; name?: string } | undefined,
  fallbackName: string
): string {
  const name = participant?.name?.trim() || fallbackName;
  const employeeId = participant?.employeeId?.trim();

  if (employeeId) {
    return `${escapeHtml(name)} (<code>${escapeHtml(employeeId)}</code>)`;
  }
  return escapeHtml(name);
}

export function formatCaseOpeningMessage(payload: OpenDiscussionRequest): string {
  const lines: string[] = [
    "🚨 <b>ESM CASE DISCUSSION</b>",
    "",
    `<b>Case:</b> ${escapeHtml(payload.caseNumber)}`,
  ];

  if (payload.projectName) {
    lines.push(`<b>Project:</b> ${escapeHtml(payload.projectName)}`);
  }
  if (payload.caseType) {
    lines.push(`<b>Type:</b> ${escapeHtml(payload.caseType)}`);
  }
  if (payload.module) {
    lines.push(`<b>Module:</b> ${escapeHtml(payload.module)}`);
  }
  if (payload.isUrgent !== undefined) {
    lines.push(`<b>Priority:</b> ${payload.isUrgent ? "Urgent" : "Normal"}`);
  }
  if (payload.status) {
    lines.push(`<b>Status:</b> ${escapeHtml(payload.status)}`);
  }
  if (payload.developmentStatus) {
    lines.push(`<b>Development Status:</b> ${escapeHtml(payload.developmentStatus)}`);
  }
  if (payload.issueDate) {
    lines.push(`<b>Issue Date:</b> ${escapeHtml(payload.issueDate)}`);
  }

  lines.push("", "<b>ISSUE</b>", "", escapeHtml(payload.issue), "", "<b>PARTICIPANTS</b>", "");

  lines.push(
    `👨‍💻 <b>Developer:</b> ${formatParticipant(payload.developer, "Assigned Developer")}`
  );

  if (
    payload.functionalConsultant?.name ||
    payload.functionalConsultant?.employeeId
  ) {
    lines.push(
      `👩‍💼 <b>Functional Consultant:</b> ${formatParticipant(
        payload.functionalConsultant,
        "Functional Consultant"
      )}`
    );
  } else {
    lines.push("👩‍💼 <b>Functional Consultant:</b> Not assigned");
  }

  if (payload.reviewer?.name || payload.reviewer?.employeeId) {
    lines.push(
      `🔍 <b>Reviewer:</b> ${formatParticipant(payload.reviewer, "Reviewer")}`
    );
  }

  lines.push(
    "",
    "This topic is dedicated to discussing and resolving this ESM case.",
    "",
    "Please keep all case-related communication inside this topic."
  );

  return lines.join("\n");
}

export function formatCaseUpdateMessage(
  payload: UpdateDiscussionRequest,
  caseNumber: string
): string {
  const lines: string[] = [
    "🔄 <b>CASE UPDATED</b>",
    "",
    `<b>Case:</b> ${escapeHtml(caseNumber)}`,
  ];

  if (payload.previousStatus) {
    lines.push(`<b>Previous Status:</b> ${escapeHtml(payload.previousStatus)}`);
  }
  if (payload.currentStatus) {
    lines.push(`<b>Current Status:</b> ${escapeHtml(payload.currentStatus)}`);
  }
  if (payload.deadLine) {
    lines.push(`<b>Deadline:</b> ${escapeHtml(payload.deadLine)}`);
  }
  if (payload.updatedBy) {
    lines.push(`<b>Updated by:</b> ${escapeHtml(payload.updatedBy)}`);
  }
  if (payload.note) {
    lines.push("", `<b>Note:</b> ${escapeHtml(payload.note)}`);
  }

  return lines.join("\n");
}

export function formatCaseClosureMessage(
  payload: CloseDiscussionRequest,
  caseNumber: string
): string {
  const lines: string[] = [
    "🔒 <b>CASE CLOSED</b>",
    "",
    `<b>Case:</b> ${escapeHtml(caseNumber)}`,
  ];

  if (payload.finalStatus) {
    lines.push(`<b>Final Status:</b> ${escapeHtml(payload.finalStatus)}`);
  }
  if (payload.closedBy) {
    lines.push(`<b>Closed by:</b> ${escapeHtml(payload.closedBy)}`);
  }
  if (payload.note) {
    lines.push(`<b>Note:</b> ${escapeHtml(payload.note)}`);
  }

  lines.push(
    "",
    "This topic has been closed. All discussion messages and history remain preserved."
  );

  return lines.join("\n");
}

export function formatCaseReopenedMessage(
  caseNumber: string,
  status?: string
): string {
  const lines: string[] = [
    "🔓 <b>CASE REOPENED</b>",
    "",
    `<b>Case:</b> ${escapeHtml(caseNumber)}`,
  ];

  if (status) {
    lines.push(`<b>Current Status:</b> ${escapeHtml(status)}`);
  }

  lines.push("", "The existing discussion topic has been reopened.");

  return lines.join("\n");
}