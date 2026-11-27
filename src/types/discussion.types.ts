import { z } from "zod";

const optionalTrimmedString = z
  .string()
  .optional()
  .transform((val) => {
    const trimmed = val?.trim();
    return trimmed && trimmed.length > 0 ? trimmed : undefined;
  });

const optionalIdString = z
  .union([z.string(), z.number()])
  .optional()
  .transform((val) => {
    if (val === undefined || val === null) {
      return undefined;
    }
    const trimmed = String(val).trim();
    return trimmed.length > 0 ? trimmed : undefined;
  });

const optionalTelegramIdString = z
  .union([z.string(), z.number()])
  .optional()
  .transform((val) => {
    if (val === undefined || val === null) {
      return undefined;
    }
    const trimmed = String(val).trim();
    return /^\d{4,20}$/.test(trimmed) ? trimmed : undefined;
  });

const participantOptionalSchema = z
  .object({
    employeeId: optionalIdString,
    name: optionalTrimmedString,
    phoneNumber: optionalTrimmedString,
    telegramId: optionalTelegramIdString,
  })
  .optional();

const requesterOptionalSchema = z
  .object({
    employeeId: optionalIdString,
    name: optionalTrimmedString,
    role: optionalTrimmedString,
    phoneNumber: optionalTrimmedString,
    telegramId: optionalTelegramIdString,
  })
  .optional();

export const openDiscussionSchema = z.object({
  caseId: z
    .union([z.string(), z.number()])
    .transform((val) => String(val).trim())
    .refine((val) => val.length > 0, {
      message: "caseId is required.",
    }),
  caseNumber: z
    .string()
    .trim()
    .min(1, "caseNumber is required.")
    .max(120, "caseNumber must not exceed 120 characters."),
  issueDate: optionalTrimmedString,
  projectName: optionalTrimmedString,
  projectNameId: optionalIdString,
  issue: z
    .string()
    .trim()
    .min(1, "issue description is required.")
    .max(3000, "issue description must not exceed 3000 characters."),
  caseType: optionalTrimmedString,
  module: optionalTrimmedString,
  developmentStatus: optionalTrimmedString,
  isUrgent: z.boolean().optional(),
  status: optionalTrimmedString,

  functionalConsultant: participantOptionalSchema,

  developer: z.object(
    {
      employeeId: z
        .union([z.string(), z.number()])
        .transform((val) => String(val).trim())
        .refine((val) => val.length > 0, {
          message: "Assigned developer employeeId is required.",
        }),
      name: optionalTrimmedString,
      phoneNumber: optionalTrimmedString,
      telegramId: optionalTelegramIdString,
    },
    {
      error: "Assigned developer is required to determine the destination group.",
    }
  ),

  reviewer: participantOptionalSchema,
  requestedBy: requesterOptionalSchema,
});

export type OpenDiscussionRequest = z.infer<typeof openDiscussionSchema>;

export type DiscussionStatus = "OPEN" | "CLOSED";

export interface DiscussionRecord {
  caseId: string;
  caseNumber: string;
  developerId: string;
  groupId: string;
  messageThreadId: number;
  status: DiscussionStatus;
  createdAt: string;
  closedAt: string | null;
}

export type MembershipStatus =
  | "NOT_INVITED"
  | "INVITED"
  | "PENDING_APPROVAL"
  | "JOINED"
  | "LEFT"
  | "REVOKED";

export type InvitationStatus =
  | "AWAITING_BOT_START"
  | "INVITED"
  | "APPROVED"
  | "DECLINED"
  | "REVOKED";

export interface ParticipantSyncResult {
  employeeId: string;
  name: string;
  role: "DEVELOPER" | "FC" | "REVIEWER" | "REQUESTER";
  telegramId?: string;
  telegramIdMapped: boolean;
  membershipStatus: MembershipStatus;
  action:
    | "ALREADY_MEMBER"
    | "INVITED"
    | "INVITE_REUSED"
    | "REQUIRES_BOT_START"
    | "UNMAPPED_TELEGRAM_ID"
    | "CHECK_FAILED";
  instruction?: string;
}

export interface OpenDiscussionResponse {
  success: boolean;
  existing: boolean;
  caseId: string;
  caseNumber: string;
  groupId: string;
  messageThreadId: number;
  status: DiscussionStatus;
  topicUrl?: string;
  botUrl?: string;
  message: string;
  participants?: ParticipantSyncResult[];
}

export const updateDiscussionSchema = z.object({
  caseId: z
    .union([z.string(), z.number()])
    .transform((val) => String(val).trim())
    .refine((val) => val.length > 0, {
      message: "caseId is required.",
    }),
  caseNumber: optionalTrimmedString,
  previousStatus: optionalTrimmedString,
  currentStatus: optionalTrimmedString,
  updatedBy: optionalTrimmedString,
  note: optionalTrimmedString,
  deadLine: optionalTrimmedString,
});

export type UpdateDiscussionRequest = z.infer<typeof updateDiscussionSchema>;

export interface UpdateDiscussionResponse {
  success: boolean;
  found: boolean;
  reopened?: boolean;
  caseId: string;
  caseNumber?: string;
  groupId?: string;
  messageThreadId?: number;
  status?: DiscussionStatus;
  topicUrl?: string;
  message: string;
}

export const closeDiscussionSchema = z.object({
  caseId: z
    .union([z.string(), z.number()])
    .transform((val) => String(val).trim())
    .refine((val) => val.length > 0, {
      message: "caseId is required.",
    }),
  caseNumber: optionalTrimmedString,
  finalStatus: optionalTrimmedString,
  closedBy: optionalTrimmedString,
  note: optionalTrimmedString,
});

export type CloseDiscussionRequest = z.infer<typeof closeDiscussionSchema>;

export interface CloseDiscussionResponse {
  success: boolean;
  found: boolean;
  alreadyClosed?: boolean;
  caseId: string;
  caseNumber?: string;
  groupId?: string;
  messageThreadId?: number;
  status?: DiscussionStatus;
  closedAt?: string | null;
  message: string;
}