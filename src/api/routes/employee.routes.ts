import { Router } from "express";
import type { Bot } from "grammy";
import { z } from "zod";
import {
  deleteTgMapperEntry,
  findEmployeeByTelegramId,
  getMapperDiagnostics,
  listTgMapperEntries,
  upsertTgMapperEntry,
} from "../../config/employees.js";
import { fulfillPendingInvitationsForEmployee } from "../../services/invitation.service.js";
import { buildTelegramBotUrl } from "../../services/telegram.service.js";
import { listBotUsers } from "../../storage/bot-user.store.js";
import { AppError } from "../../utils/errors.js";
import { requireApiKey } from "../middleware/auth.middleware.js";

const upsertEmployeeSchema = z.object({
  phoneNumber: z
    .union([z.string(), z.number()])
    .transform((v) => String(v).trim())
    .refine((v) => v.length > 0, { message: "phoneNumber is required." }),
  name: z.string().trim().min(1, "name is required.").max(120),
  telegramId: z
    .union([z.string(), z.number()])
    .transform((v) => String(v).trim())
    .refine((v) => /^\d{4,20}$/.test(v), {
      message: "telegramId must be a valid personal numeric Telegram user ID.",
    }),
  department: z
    .string()
    .nullable()
    .optional()
    .transform((v) => {
      const trimmed = v?.trim();
      return trimmed && trimmed.length > 0 ? trimmed : null;
    }),
});

const deleteEmployeeSchema = z.object({
  phoneNumber: z
    .union([z.string(), z.number()])
    .transform((v) => String(v).trim())
    .refine((v) => v.length > 0, { message: "phoneNumber is required." }),
});

function buildDirectorySnapshot(botUsername?: string) {
  const diagnostics = getMapperDiagnostics();
  const mappings = listTgMapperEntries();
  const mappedByTgId = new Map(mappings.map((m) => [m.telegramId, m]));

  const botUsers = listBotUsers(100).map((u) => {
    const mapped = mappedByTgId.get(u.telegramId);
    const fullName = [u.firstName, u.lastName].filter(Boolean).join(" ").trim();
    return {
      telegramId: u.telegramId,
      username: u.username,
      fullName: fullName || (u.username ? `@${u.username}` : u.telegramId),
      startedAt: u.startedAt,
      lastSeenAt: u.lastSeenAt,
      isMapped: Boolean(mapped),
      mappedName: mapped?.name ?? null,
      mappedPhone: mapped?.phoneNumber ?? null,
    };
  });

  const cleanUsername = botUsername?.trim() || process.env.BOT_USERNAME?.trim();

  return {
    mapperLoaded: diagnostics.mapperLoaded,
    botUsername: cleanUsername ?? null,
    botUrl: buildTelegramBotUrl(cleanUsername) ?? null,
    mappings,
    botUsers,
  };
}

export function createEmployeeRouter(
  bot: Bot,
  botUsername?: string
): Router {
  const router = Router();
  router.use(requireApiKey);

  router.get("/", (_req, res) => {
    res.status(200).json({
      success: true,
      ...buildDirectorySnapshot(botUsername),
    });
  });

  router.post("/upsert", async (req, res, next) => {
    try {
      const payload = upsertEmployeeSchema.parse(req.body);

      let entry;
      try {
        entry = upsertTgMapperEntry(payload);
      } catch (err) {
        throw new AppError(
          400,
          err instanceof Error ? err.message : "Invalid employee mapping.",
          "INVALID_EMPLOYEE_MAPPING"
        );
      }

      const employee = findEmployeeByTelegramId(entry.telegramId);
      if (employee) {
        await fulfillPendingInvitationsForEmployee(bot, employee, {
          includeActiveInvites: false,
        }).catch(() => undefined);
      }

      res.status(200).json({
        success: true,
        entry,
        ...buildDirectorySnapshot(botUsername),
      });
    } catch (error) {
      next(error);
    }
  });

  router.post("/delete", (req, res, next) => {
    try {
      const payload = deleteEmployeeSchema.parse(req.body);
      let deleted = false;
      try {
        deleted = deleteTgMapperEntry(payload.phoneNumber);
      } catch (err) {
        throw new AppError(
          400,
          err instanceof Error ? err.message : "Invalid phone number.",
          "INVALID_PHONE_NUMBER"
        );
      }

      res.status(200).json({
        success: true,
        deleted,
        ...buildDirectorySnapshot(botUsername),
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}