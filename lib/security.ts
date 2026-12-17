/**
 * Sanitizes untrusted user text inputs (names, delivery addresses, landmarks,
 * drink notes, product descriptions) before storing in Firestore to eliminate
 * HTML/script payloads and control characters while keeping normal punctuation intact.
 */
export function sanitizeTextInput(input: unknown, maxLength = 240): string {
  if (typeof input !== 'string') return '';

  const withoutScripts = input
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[<>]/g, '')
    .replace(/(?:javascript|vbscript):/gi, '')
    .replace(/data:\s*text\/html/gi, '')
    .replace(/on[a-z]+\s*=/gi, '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ');

  const normalizedWhitespace = withoutScripts.replace(/\s+/g, ' ').trim();
  if (maxLength > 0 && normalizedWhitespace.length > maxLength) {
    return normalizedWhitespace.slice(0, maxLength).trim();
  }
  return normalizedWhitespace;
}
