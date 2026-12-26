type LogLevel = 'info' | 'warn' | 'error';

const REDACTED_KEYS = new Set([
  'authorization',
  'cookie',
  'set-cookie',
  'password',
  'secret',
  'apikey',
  'api_key',
  'gemini_api_key',
  'groq_api_key',
  'groqapikey',
  'x-api-key',
  'x_api_key',
  'token',
  'access_token',
  'accesstoken',
  'refresh_token',
  'refreshtoken',
  'id_token',
  'idtoken',
  'credentials',
  'credential',
  'prompt',
  'rawprompt',
  'raw_prompt',
]);

const MAX_STRING_LEN = 240;
const MAX_NESTING_DEPTH = 5;

export function scrubSensitiveString(value: string): string {
  const scrubbed = value
    .replace(/gsk_[a-zA-Z0-9_-]{8,}/g, '[REDACTED_GROQ_KEY]')
    .replace(/AIza[0-9A-Za-z_-]{16,}/g, '[REDACTED_API_KEY]')
    .replace(/sk-[a-zA-Z0-9_-]{12,}/g, '[REDACTED_API_KEY]')
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi, '$1 [REDACTED]');

  return scrubbed.length > MAX_STRING_LEN ? `${scrubbed.slice(0, MAX_STRING_LEN)}…` : scrubbed;
}

function sanitizeValue(value: unknown, depth: number): unknown {
  if (depth > MAX_NESTING_DEPTH) {
    return '[truncated]';
  }
  if (typeof value === 'string') {
    return scrubSensitiveString(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, depth + 1));
  }
  if (value && typeof value === 'object') {
    const cleanObj: Record<string, unknown> = {};
    for (const [key, nestedValue] of Object.entries(value as Record<string, unknown>)) {
      if (REDACTED_KEYS.has(key.toLowerCase())) {
        cleanObj[key] = '[redacted]';
      } else {
        cleanObj[key] = sanitizeValue(nestedValue, depth + 1);
      }
    }
    return cleanObj;
  }
  return value;
}

export function sanitizeLogMeta(
  meta?: Record<string, unknown>,
): Record<string, unknown> | undefined {
  if (!meta) return undefined;
  return sanitizeValue(meta, 0) as Record<string, unknown>;
}

function writeLog(level: LogLevel, event: string, meta?: Record<string, unknown>): void {
  const entry = {
    ts: new Date().toISOString(),
    level,
    event,
    ...(sanitizeLogMeta(meta) ?? {}),
  };
  const line = JSON.stringify(entry);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export const logger = {
  info: (event: string, meta?: Record<string, unknown>) => writeLog('info', event, meta),
  warn: (event: string, meta?: Record<string, unknown>) => writeLog('warn', event, meta),
  error: (event: string, meta?: Record<string, unknown>) => writeLog('error', event, meta),
};
