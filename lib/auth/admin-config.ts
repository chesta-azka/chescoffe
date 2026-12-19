export const DEFAULT_ADMIN_EMAIL = 'chestacoffe@gmail.com';

/**
 * Parses a single email or comma-separated allowlist of admin emails.
 * Always includes DEFAULT_ADMIN_EMAIL (chestacoffe@gmail.com) so primary owner access is never lost.
 */
export function parseAdminEmailList(rawEnv?: string | null): string[] {
  const parsed =
    rawEnv && rawEnv.trim().length > 0
      ? rawEnv
          .split(',')
          .map((entry) => entry.trim().toLowerCase())
          .filter((entry) => entry.length > 3 && entry.includes('@'))
      : [];

  const unique = new Set<string>([DEFAULT_ADMIN_EMAIL, ...parsed]);
  return Array.from(unique);
}

export function isSuperAdminEmail(email: string | null | undefined): boolean {
  if (!email || typeof email !== 'string') return false;
  return email.trim().toLowerCase() === DEFAULT_ADMIN_EMAIL;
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
  return isSuperAdminEmail(email) || isEmailInAdminList(email, getPublicAdminEmails());
}
