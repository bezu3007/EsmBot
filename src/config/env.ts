import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const optionalTrimmedString = z
  .string()
  .optional()
  .transform((val) => {
    const trimmed = val?.trim();
    return trimmed && trimmed.length > 0 ? trimmed : undefined;
  });

const envSchema = z.object({
  BOT_TOKEN: z
    .string()
    .trim()
    .min(1, "BOT_TOKEN is required in .env to connect to Telegram."),
  BOT_USERNAME: optionalTrimmedString,
  PORT: z.coerce.number().int().positive().default(3001),
  API_KEY: optionalTrimmedString,
  DEVELOPER_TELEGRAM_ID: optionalTrimmedString,
  FC_TELEGRAM_ID: optionalTrimmedString,
  DISCUSSION_GROUP_ID: optionalTrimmedString,
  DEVELOPER_GROUP_ID: optionalTrimmedString,
  ADMIN_TELEGRAM_ID: optionalTrimmedString,
  TG_MAPPER_PATH: optionalTrimmedString,
  DATABASE_PATH: optionalTrimmedString,
  CORS_ORIGIN: optionalTrimmedString,
  DISABLE_POLLING: z
    .string()
    .optional()
    .transform((val) => val?.trim().toLowerCase() === "true"),
});

export type EnvConfig = z.infer<typeof envSchema>;

let cachedEnv: EnvConfig | null = null;

export function loadEnv(): EnvConfig {
  if (cachedEnv) {
    return cachedEnv;
  }

  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${issues}`);
  }

  cachedEnv = parsed.data;
  return cachedEnv;
}