import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { sanitizeTextInput } from '@/lib/security';
import type { AuditLogCategory } from '@/types';

const SENSITIVE_META_KEY_RE =
  /(token|secret|password|authorization|apikey|api_key|privatekey|private_key|cookie|credential)/i;

export function sanitizeAuditMetadata(
  metadata: Record<string, unknown> | undefined
): Record<string, unknown> {
  if (!metadata || typeof metadata !== 'object') return {};
  const clean: Record<string, unknown> = {};
  let count = 0;

  for (const [key, val] of Object.entries(metadata)) {
    if (count >= 16) break;
    if (!key || SENSITIVE_META_KEY_RE.test(key)) continue;

    const safeKey = key.replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 48);
    if (!safeKey) continue;

    if (typeof val === 'string') {
      clean[safeKey] = sanitizeTextInput(val, 180);
      count += 1;
    } else if (typeof val === 'number' && Number.isFinite(val)) {
      clean[safeKey] = val;
      count += 1;
    } else if (typeof val === 'boolean') {
      clean[safeKey] = val;
      count += 1;
    } else if (val === null) {
      clean[safeKey] = null;
      count += 1;
    }
  }

  return clean;
}

export interface LogAuditEventInput {
  category: AuditLogCategory;
  action: string;
  actor: string;
  metadata?: Record<string, unknown>;
}

/**
 * Writes an immutable operational or security event to Firestore `audit_logs`.
 * Runs strictly non-blocking inside try/catch so a logging issue NEVER breaks
 * checkout, webhooks, or admin mutations.
 */
export async function logAuditEvent(input: LogAuditEventInput): Promise<void> {
  try {
    if (!adminDb) return;
    const category: AuditLogCategory =
      input.category === 'ORDER' ||
      input.category === 'ADMIN' ||
      input.category === 'SECURITY'
        ? input.category
        : 'ADMIN';
    const action = sanitizeTextInput(input.action, 120) || 'UNKNOWN_ACTION';
    const actor = sanitizeTextInput(input.actor, 120) || 'system';
    const metadata = sanitizeAuditMetadata(input.metadata);
    const nowMs = Date.now();

    await adminDb.collection('audit_logs').add({
      category,
      action,
      actor,
      metadata,
      createdAtMs: nowMs,
      createdAt: FieldValue.serverTimestamp(),
    });
  } catch (err) {
    console.warn('Non-blocking audit log warning:', err);
  }
}
