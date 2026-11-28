import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getDatabase } from "../storage/database.js";
import { logger } from "../utils/logger.js";

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT_DIR = path.resolve(MODULE_DIR, "..", "..");

export type EmployeeRole =
  | "DEVELOPER"
  | "FC"
  | "REVIEWER"
  | "ADMIN"
  | "PM"
  | "REQUESTER"
  | "EMPLOYEE";

export interface EmployeeConfig {
  employeeId: string;
  name: string;
  role: EmployeeRole;
  telegramId: string | undefined;
  phoneNumber?: string;
  department?: string | null;
  source?: "env" | "mapper" | "directory";
}

interface RawTgMapperEntry {
  phoneNumber?: unknown;
  name?: unknown;
  telegramId?: unknown;
  department?: unknown;
}

interface ParsedMapperEntry {
  normalizedPhone: string;
  rawPhone: string;
  name: string;
  telegramId: string;
  department: string | null;
}

let cachedMapperFilePath: string | null = null;
let cachedMapperMtimeMs = -1;
let cachedMapperEntries: ParsedMapperEntry[] = [];

export function normalizePhoneNumber(
  rawPhone?: string | number | null
): string | undefined {
  if (rawPhone === null || rawPhone === undefined) {
    return undefined;
  }

  let digits = String(rawPhone).replace(/\D/g, "");
  if (!digits) {
    return undefined;
  }

  if (digits.startsWith("00")) {
    digits = digits.slice(2);
  }

  if (digits.startsWith("251") && digits.length >= 12) {
    digits = digits.slice(3);
  }

  digits = digits.replace(/^0+/, "");
  return digits.length >= 7 ? digits : undefined;
}

export function isValidPersonalTelegramId(raw?: unknown): string | undefined {
  if (raw === null || raw === undefined) {
    return undefined;
  }
  const value = String(raw).trim();
  if (!/^\d{4,20}$/.test(value)) {
    return undefined;
  }
  return value;
}

function resolveMapperFilePath(): string | null {
  const candidates = [
    process.env.TG_MAPPER_PATH?.trim(),
    path.resolve(process.cwd(), "data", "esm_tg_mapper.json"),
    path.resolve(process.cwd(), "esm_tg_mapper.json"),
    path.resolve(PROJECT_ROOT_DIR, "data", "esm_tg_mapper.json"),
    path.resolve(PROJECT_ROOT_DIR, "esm_tg_mapper.json"),
    path.resolve(
      process.cwd(),
      "..",
      "esm-tracker",
      "src",
      "shared",
      "esm_tg_mapper.json"
    ),
    path.resolve(
      PROJECT_ROOT_DIR,
      "..",
      "esm-tracker",
      "src",
      "shared",
      "esm_tg_mapper.json"
    ),
  ].filter((p): p is string => Boolean(p));

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    } catch {
      // Ignore inaccessible candidates
    }
  }

  return null;
}

export function loadTgMapperEntries(): ParsedMapperEntry[] {
  const filePath = resolveMapperFilePath();
  if (!filePath) {
    cachedMapperFilePath = null;
    cachedMapperMtimeMs = -1;
    cachedMapperEntries = [];
    return [];
  }

  try {
    const stat = fs.statSync(filePath);
    if (
      cachedMapperFilePath === filePath &&
      cachedMapperMtimeMs === stat.mtimeMs
    ) {
      return cachedMapperEntries;
    }

    const rawText = fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, "");
    const parsed = JSON.parse(rawText) as unknown;
    if (!Array.isArray(parsed)) {
      logger.warn("esm_tg_mapper.json must contain a JSON array", { filePath });
      return [];
    }

    const entries: ParsedMapperEntry[] = [];
    for (const item of parsed as RawTgMapperEntry[]) {
      const normalizedPhone = normalizePhoneNumber(
        item.phoneNumber as string | number | undefined
      );
      const telegramId = isValidPersonalTelegramId(item.telegramId);
      if (!telegramId) {
        continue;
      }

      entries.push({
        normalizedPhone: normalizedPhone ?? "",
        rawPhone: item.phoneNumber != null ? String(item.phoneNumber).trim() : "",
        name:
          typeof item.name === "string" && item.name.trim()
            ? item.name.trim()
            : normalizedPhone
              ? `Employee (${normalizedPhone})`
              : `Employee (${telegramId})`,
        telegramId,
        department:
          typeof item.department === "string" ? item.department.trim() : null,
      });
    }

    cachedMapperFilePath = filePath;
    cachedMapperMtimeMs = stat.mtimeMs;
    cachedMapperEntries = entries;

    logger.info("Loaded employee Telegram mapper JSON", {
      filePath,
      validEntries: entries.length,
    });
    return entries;
  } catch (error) {
    logger.warn("Failed loading esm_tg_mapper.json", { filePath, error });
    return [];
  }
}

export function getMapperDiagnostics(): {
  mapperLoaded: boolean;
  mapperEntryCount: number;
} {
  const entries = loadTgMapperEntries();
  return {
    mapperLoaded: cachedMapperFilePath !== null,
    mapperEntryCount: entries.length,
  };
}

export interface TgMapperItem {
  phoneNumber: string;
  rawPhone: string;
  name: string;
  telegramId: string;
  department: string | null;
}

function getWritableMapperFilePath(): string {
  const existing = resolveMapperFilePath();
  if (existing) {
    return existing;
  }

  const configured = process.env.TG_MAPPER_PATH?.trim();
  if (configured) {
    return path.resolve(configured);
  }

  return path.resolve(PROJECT_ROOT_DIR, "data", "esm_tg_mapper.json");
}

function readRawMapperArray(filePath: string): RawTgMapperEntry[] {
  if (!fs.existsSync(filePath)) {
    return [];
  }
  const rawText = fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, "");
  const parsed = JSON.parse(rawText) as unknown;
  if (!Array.isArray(parsed)) {
    throw new Error("esm_tg_mapper.json must contain a JSON array.");
  }
  return parsed as RawTgMapperEntry[];
}

function writeRawMapperArray(filePath: string, items: RawTgMapperEntry[]): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(items, null, 2)}\n`, "utf8");
  cachedMapperMtimeMs = -1;
  cachedMapperFilePath = filePath;
}

export function listTgMapperEntries(): TgMapperItem[] {
  return loadTgMapperEntries().map((entry) => ({
    phoneNumber: entry.normalizedPhone || entry.rawPhone,
    rawPhone: entry.rawPhone,
    name: entry.name,
    telegramId: entry.telegramId,
    department: entry.department,
  }));
}

export function upsertTgMapperEntry(input: {
  phoneNumber: string | number;
  name: string;
  telegramId: string | number;
  department?: string | null;
}): TgMapperItem {
  const normalizedPhone = normalizePhoneNumber(input.phoneNumber);
  if (!normalizedPhone) {
    throw new Error("A valid phone number (at least 7 digits) is required.");
  }

  const validTelegramId = isValidPersonalTelegramId(input.telegramId);
  if (!validTelegramId) {
    throw new Error(
      "A valid personal Telegram ID (4-20 positive digits) is required."
    );
  }

  const cleanName = input.name.trim() || `Employee (${normalizedPhone})`;
  const cleanDepartment =
    typeof input.department === "string" && input.department.trim()
      ? input.department.trim()
      : null;

  const filePath = getWritableMapperFilePath();
  const existing = readRawMapperArray(filePath);

  let updated = false;
  const nextList = existing.map((item) => {
    const itemPhone = normalizePhoneNumber(
      item.phoneNumber as string | number | undefined
    );
    if (itemPhone === normalizedPhone) {
      updated = true;
      return {
        phoneNumber: normalizedPhone,
        name: cleanName,
        telegramId: validTelegramId,
        department: cleanDepartment,
      };
    }
    return item;
  });

  if (!updated) {
    nextList.push({
      phoneNumber: normalizedPhone,
      name: cleanName,
      telegramId: validTelegramId,
      department: cleanDepartment,
    });
  }

  writeRawMapperArray(filePath, nextList);

  upsertDiscoveredEmployee({
    employeeId: `PHONE:${normalizedPhone}`,
    name: cleanName,
    role: "EMPLOYEE",
    phoneNumber: normalizedPhone,
    telegramId: validTelegramId,
  });

  logger.info("Updated employee mapping in esm_tg_mapper.json", {
    phoneNumber: normalizedPhone,
    telegramId: validTelegramId,
    name: cleanName,
    updated,
  });

  return {
    phoneNumber: normalizedPhone,
    rawPhone: normalizedPhone,
    name: cleanName,
    telegramId: validTelegramId,
    department: cleanDepartment,
  };
}

export function deleteTgMapperEntry(phoneNumber: string | number): boolean {
  const normalizedPhone = normalizePhoneNumber(phoneNumber);
  if (!normalizedPhone) {
    throw new Error("A valid phone number is required.");
  }

  const filePath = getWritableMapperFilePath();
  const existing = readRawMapperArray(filePath);
  const nextList = existing.filter((item) => {
    const itemPhone = normalizePhoneNumber(
      item.phoneNumber as string | number | undefined
    );
    return itemPhone !== normalizedPhone;
  });

  const removed = nextList.length !== existing.length;
  if (removed) {
    writeRawMapperArray(filePath, nextList);
  }

  try {
    const db = getDatabase();
    db.prepare(
      `DELETE FROM employee_directory WHERE phoneNumber = ? OR UPPER(employeeId) = UPPER(?)`
    ).run(normalizedPhone, `PHONE:${normalizedPhone}`);
  } catch {
    // Database may not be initialized in isolated unit tests
  }

  logger.info("Removed employee mapping from esm_tg_mapper.json", {
    phoneNumber: normalizedPhone,
    removed,
  });

  return removed;
}

export function getConfiguredEmployees(): EmployeeConfig[] {
  const configured: EmployeeConfig[] = [
    {
      employeeId: "47394",
      name: "Test Developer",
      role: "DEVELOPER",
      telegramId: isValidPersonalTelegramId(process.env.DEVELOPER_TELEGRAM_ID),
      source: "env",
    },
    {
      employeeId: "39622",
      name: "Test Functional Consultant",
      role: "FC",
      telegramId: isValidPersonalTelegramId(process.env.FC_TELEGRAM_ID),
      source: "env",
    },
  ];

  const adminTelegramId = isValidPersonalTelegramId(
    process.env.ADMIN_TELEGRAM_ID
  );
  if (adminTelegramId) {
    configured.push({
      employeeId: "ADMIN001",
      name: "ESM Administrator",
      role: "ADMIN",
      telegramId: adminTelegramId,
      source: "env",
    });
  }

  return configured;
}

export function upsertDiscoveredEmployee(params: {
  employeeId: string;
  name: string;
  role: EmployeeRole;
  phoneNumber?: string;
  telegramId: string;
}): void {
  const validTgId = isValidPersonalTelegramId(params.telegramId);
  const normalizedEmployeeId = params.employeeId.trim();
  if (!validTgId || !normalizedEmployeeId) {
    return;
  }

  try {
    const db = getDatabase();
    db.prepare(
      `INSERT INTO employee_directory (
        employeeId, name, role, phoneNumber, telegramId, updatedAt
      ) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(employeeId) DO UPDATE SET
        name = excluded.name,
        role = excluded.role,
        phoneNumber = COALESCE(excluded.phoneNumber, employee_directory.phoneNumber),
        telegramId = excluded.telegramId,
        updatedAt = excluded.updatedAt`
    ).run(
      normalizedEmployeeId,
      params.name.trim() || normalizedEmployeeId,
      params.role,
      normalizePhoneNumber(params.phoneNumber) ?? null,
      validTgId,
      new Date().toISOString()
    );
  } catch {
    // Database may not be initialized in isolated unit tests
  }
}

function findDirectoryEmployeeByTelegramId(
  telegramId: string
): EmployeeConfig | undefined {
  try {
    const db = getDatabase();
    const row = db
      .prepare(
        `SELECT employeeId, name, role, phoneNumber, telegramId
         FROM employee_directory
         WHERE telegramId = ?
         ORDER BY updatedAt DESC
         LIMIT 1`
      )
      .get(telegramId) as
      | {
          employeeId: string;
          name: string;
          role: EmployeeRole;
          phoneNumber: string | null;
          telegramId: string;
        }
      | undefined;

    if (!row) {
      return undefined;
    }

    return {
      employeeId: row.employeeId,
      name: row.name,
      role: row.role,
      phoneNumber: row.phoneNumber ?? undefined,
      telegramId: row.telegramId,
      source: "directory",
    };
  } catch {
    return undefined;
  }
}

function findDirectoryEmployeeById(
  employeeId: string
): EmployeeConfig | undefined {
  try {
    const db = getDatabase();
    const row = db
      .prepare(
        `SELECT employeeId, name, role, phoneNumber, telegramId
         FROM employee_directory
         WHERE UPPER(employeeId) = UPPER(?)
         LIMIT 1`
      )
      .get(employeeId.trim()) as
      | {
          employeeId: string;
          name: string;
          role: EmployeeRole;
          phoneNumber: string | null;
          telegramId: string;
        }
      | undefined;

    if (!row) {
      return undefined;
    }

    return {
      employeeId: row.employeeId,
      name: row.name,
      role: row.role,
      phoneNumber: row.phoneNumber ?? undefined,
      telegramId: row.telegramId,
      source: "directory",
    };
  } catch {
    return undefined;
  }
}

function findDirectoryEmployeeByPhone(
  normalizedPhone: string
): EmployeeConfig | undefined {
  try {
    const db = getDatabase();
    const row = db
      .prepare(
        `SELECT employeeId, name, role, phoneNumber, telegramId
         FROM employee_directory
         WHERE phoneNumber = ?
         ORDER BY updatedAt DESC
         LIMIT 1`
      )
      .get(normalizedPhone) as
      | {
          employeeId: string;
          name: string;
          role: EmployeeRole;
          phoneNumber: string | null;
          telegramId: string;
        }
      | undefined;

    if (!row) {
      return undefined;
    }

    return {
      employeeId: row.employeeId,
      name: row.name,
      role: row.role,
      phoneNumber: row.phoneNumber ?? undefined,
      telegramId: row.telegramId,
      source: "directory",
    };
  } catch {
    return undefined;
  }
}

export function findEmployeeByPhone(
  rawPhone?: string | number | null
): EmployeeConfig | undefined {
  const normalizedPhone = normalizePhoneNumber(rawPhone);
  if (!normalizedPhone) {
    return undefined;
  }

  const mapperMatch = loadTgMapperEntries().find(
    (entry) => entry.normalizedPhone === normalizedPhone
  );
  if (mapperMatch) {
    return {
      employeeId: `PHONE:${mapperMatch.normalizedPhone}`,
      name: mapperMatch.name,
      role: "EMPLOYEE",
      telegramId: mapperMatch.telegramId,
      phoneNumber: mapperMatch.normalizedPhone,
      department: mapperMatch.department,
      source: "mapper",
    };
  }

  return findDirectoryEmployeeByPhone(normalizedPhone);
}

export function findEmployeeByTelegramId(
  telegramId: string | number
): EmployeeConfig | undefined {
  const normalizedId = String(telegramId).trim();
  if (!normalizedId) {
    return undefined;
  }

  const envMatch = getConfiguredEmployees().find(
    (emp) => emp.telegramId === normalizedId
  );
  if (envMatch) {
    return envMatch;
  }

  const dirMatch = findDirectoryEmployeeByTelegramId(normalizedId);
  if (dirMatch) {
    return dirMatch;
  }

  const mapperMatch = loadTgMapperEntries().find(
    (entry) => entry.telegramId === normalizedId
  );
  if (mapperMatch) {
    return {
      employeeId: mapperMatch.normalizedPhone
        ? `PHONE:${mapperMatch.normalizedPhone}`
        : `TG:${mapperMatch.telegramId}`,
      name: mapperMatch.name,
      role: "EMPLOYEE",
      telegramId: mapperMatch.telegramId,
      phoneNumber: mapperMatch.normalizedPhone || undefined,
      department: mapperMatch.department,
      source: "mapper",
    };
  }

  return undefined;
}

export function findEmployeeById(
  employeeId: string
): EmployeeConfig | undefined {
  const normalizedId = employeeId.trim().toUpperCase();
  if (!normalizedId) {
    return undefined;
  }

  const envMatch = getConfiguredEmployees().find(
    (emp) => emp.employeeId.toUpperCase() === normalizedId
  );
  if (envMatch) {
    return envMatch;
  }

  return findDirectoryEmployeeById(normalizedId);
}