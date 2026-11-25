export type EmployeeRole = "DEVELOPER" | "FC" | "REVIEWER" | "ADMIN";

export interface EmployeeConfig {
  employeeId: string;
  name: string;
  role: EmployeeRole;
  telegramId: string | undefined;
}

export function getConfiguredEmployees(): EmployeeConfig[] {
  const configured: EmployeeConfig[] = [
    {
      employeeId: "47394",
      name: "Test Developer",
      role: "DEVELOPER",
      telegramId: process.env.DEVELOPER_TELEGRAM_ID?.trim() || undefined,
    },
    {
      employeeId: "39622",
      name: "Test Functional Consultant",
      role: "FC",
      telegramId: process.env.FC_TELEGRAM_ID?.trim() || undefined,
    },
  ];

  const adminTelegramId = process.env.ADMIN_TELEGRAM_ID?.trim() || undefined;
  if (adminTelegramId) {
    configured.push({
      employeeId: "ADMIN001",
      name: "ESM Administrator",
      role: "ADMIN",
      telegramId: adminTelegramId,
    });
  }

  return configured;
}

export function findEmployeeByTelegramId(
  telegramId: string | number
): EmployeeConfig | undefined {
  const normalizedId = String(telegramId).trim();
  if (!normalizedId) {
    return undefined;
  }
  return getConfiguredEmployees().find(
    (emp) => emp.telegramId === normalizedId
  );
}

export function findEmployeeById(
  employeeId: string
): EmployeeConfig | undefined {
  const normalizedId = employeeId.trim().toUpperCase();
  if (!normalizedId) {
    return undefined;
  }
  return getConfiguredEmployees().find(
    (emp) => emp.employeeId.toUpperCase() === normalizedId
  );
}
