export const NEW_PASSWORD_REQUIREMENTS =
  'Use at least 8 characters with an uppercase letter, a lowercase letter, a number, and a symbol.';

export function isStrongNewPassword(password: string): boolean {
  return password.length >= 8 && /[A-Z]/.test(password) && /[a-z]/.test(password) && /[0-9]/.test(password) && /[^A-Za-z0-9]/.test(password);
}
