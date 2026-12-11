// Expo SecureStore keys may contain only letters, digits, periods, hyphens and underscores.
// Encode each other character so account and device identifiers remain distinct.
function safeKeyPart(value: string): string {
  return Array.from(value, (character) => character.codePointAt(0)!.toString(16)).join('_');
}

export function primaryAttendanceChoiceKey(email: string | null | undefined): string | null {
  const account = email?.trim().toLowerCase();
  return account ? `hrms.attendance.primary-choice.${safeKeyPart(account)}` : null;
}

export function attendanceDeviceApprovalKey(
  companyId: string | number | null | undefined,
  userId: string | number | null | undefined,
  deviceIdentifier: string,
): string {
  return `hrms.attendance.approved.${safeKeyPart(String(companyId))}.${safeKeyPart(String(userId))}.${safeKeyPart(deviceIdentifier)}`;
}
