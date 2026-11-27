export function getUnifiedDiscussionGroupId(): string | undefined {
  return (
    process.env.DISCUSSION_GROUP_ID?.trim() ||
    process.env.DEVELOPER_GROUP_ID?.trim() ||
    undefined
  );
}

export function getDeveloperGroups(): Record<string, string | undefined> {
  return {
    UNIFIED_GROUP: getUnifiedDiscussionGroupId(),
  };
}

export function getDeveloperGroupId(
  _developerEmployeeId?: string
): string | undefined {
  return getUnifiedDiscussionGroupId();
}

export function isManagedDiscussionGroup(groupId: string): boolean {
  const configuredGroupId = getUnifiedDiscussionGroupId();
  return Boolean(configuredGroupId && groupId.trim() === configuredGroupId);
}