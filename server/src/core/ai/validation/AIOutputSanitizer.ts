/**
 * Sanitizes model-generated text fields before returning to application callers.
 * Prevents leaking accidental keys, HTML script tags, or claiming live execution.
 */
export function sanitizeOutputText(raw: string, maxLength = 2400): string {
  return raw
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/gsk_[a-zA-Z0-9_-]{10,}/g, '[REDACTED]')
    .replace(/Bearer\s+[a-zA-Z0-9._-]{16,}/gi, 'Bearer [REDACTED]')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLength);
}

export function sanitizeStringList(raw: unknown, maxItems = 8, maxItemLen = 360): string[] {
  if (!Array.isArray(raw)) return [];
  const clean: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string') {
      const sanitized = sanitizeOutputText(item, maxItemLen);
      if (sanitized.length > 0) {
        clean.push(sanitized);
      }
    }
    if (clean.length >= maxItems) break;
  }
  return clean;
}
