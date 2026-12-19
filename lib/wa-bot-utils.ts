/**
 * Pure helpers for WhatsApp Bot pairing phone normalization and 8-digit pairing code formatting.
 */

export function normalizeBotPairingPhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return null;

  let normalized = digits;
  if (normalized.startsWith('08')) {
    normalized = `62${normalized.slice(1)}`;
  } else if (normalized.startsWith('8') && normalized.length >= 9 && normalized.length <= 13) {
    normalized = `62${normalized}`;
  }

  if (normalized.length < 10 || normalized.length > 15) {
    return null;
  }

  return normalized;
}

export function formatPairingCodeDisplay(
  rawCode: string | null | undefined
): string | null {
  if (!rawCode || typeof rawCode !== 'string') return null;
  const cleaned = rawCode.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  if (!cleaned) return null;
  if (cleaned.length === 8) {
    return `${cleaned.slice(0, 4)} - ${cleaned.slice(4)}`;
  }
  return rawCode.trim().toUpperCase();
}
