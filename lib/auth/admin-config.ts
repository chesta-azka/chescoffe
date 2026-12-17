export const DEFAULT_ADMIN_EMAIL = 'chestacoffe@gmail.com';

/**
 * Parses a single email or comma-separated allowlist of admin emails.
 * Defaults to chestacoffe@gmail.com when unset.
 */
export function parseAdminEmailList(rawEnv?: string | null): string[] {
  const source = rawEnv && rawEnv.trim().length > 0 ? rawEnv : DEFAULT_ADMIN_EMAIL;
  const emails = source
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry.length > 3 && entry.includes('@'));

  return emails.length > 0 ? emails : [DEFAULT_ADMIN_EMAIL];
}

export function isEmailInAdminList(
  email: string | null | undefined,
  allowedEmails: readonly string[]
): boolean {
  if (!email || typeof email !== 'string') return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  return allowedEmails.includes(normalized);
}

export function getPublicAdminEmails(): string[] {
  return parseAdminEmailList(process.env.NEXT_PUBLIC_ADMIN_EMAIL);
}

export function isClientAdminEmail(email: string | null | undefined): boolean {
  return isEmailInAdminList(email, getPublicAdminEmails());
}
