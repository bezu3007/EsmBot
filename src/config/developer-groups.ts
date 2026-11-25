export function getDeveloperGroups(): Record<string, string | undefined> {
  return {
    "47394": process.env.DEVELOPER_GROUP_ID?.trim() || undefined,
  };
}

export function getDeveloperGroupId(
  developerEmployeeId: string
): string | undefined {
  const groups = getDeveloperGroups();
  const normalizedId = developerEmployeeId.trim().toUpperCase();
  return groups[normalizedId];
}
