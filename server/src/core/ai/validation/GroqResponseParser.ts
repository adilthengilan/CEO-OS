import { AppError } from '../../../utils/errors';
import { sanitizeOutputText, sanitizeStringList } from './AIOutputSanitizer';

export interface ParsedGroqNarrative {
  readonly executiveSummary: string;
  readonly evidence: readonly string[];
  readonly assumptions: readonly string[];
  readonly risks: readonly string[];
  readonly recommendationNotes: readonly string[];
  readonly taskSuggestions: readonly {
    readonly title: string;
    readonly description: string;
    readonly effort: string;
    readonly priority: 'critical' | 'high' | 'medium' | 'low';
  }[];
}

export const GROQ_EXECUTIVE_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: [
    'executiveSummary',
    'evidence',
    'assumptions',
    'risks',
    'recommendationNotes',
    'taskSuggestions',
  ],
  properties: {
    executiveSummary: { type: 'string' },
    evidence: { type: 'array', items: { type: 'string' } },
    assumptions: { type: 'array', items: { type: 'string' } },
    risks: { type: 'array', items: { type: 'string' } },
    recommendationNotes: { type: 'array', items: { type: 'string' } },
    taskSuggestions: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['title', 'description', 'effort', 'priority'],
        properties: {
          title: { type: 'string' },
          description: { type: 'string' },
          effort: { type: 'string' },
          priority: { type: 'string', enum: ['critical', 'high', 'medium', 'low'] },
        },
      },
    },
  },
};

function stripCodeFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }
  return trimmed;
}

/**
 * Safely parses and sanitizes Groq JSON output.
 * Ignores any model attempts to supply safety flags, org IDs, division scopes,
 * or financial totals — those are always overwritten server-side.
 */
export function parseGroqNarrativeJson(rawContent: string): ParsedGroqNarrative {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripCodeFences(rawContent));
  } catch {
    throw new AppError({
      message: 'AI provider returned malformed JSON output.',
      statusCode: 502,
      code: 'GROQ_INVALID_JSON',
    });
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new AppError({
      message: 'AI provider returned a non-object JSON payload.',
      statusCode: 502,
      code: 'GROQ_INVALID_SCHEMA',
    });
  }

  const obj = parsed as Record<string, unknown>;
  const rawSummary = typeof obj.executiveSummary === 'string' ? obj.executiveSummary : '';
  const executiveSummary = sanitizeOutputText(rawSummary, 2000);
  if (!executiveSummary) {
    throw new AppError({
      message: 'AI provider response is missing required executiveSummary field.',
      statusCode: 502,
      code: 'GROQ_INVALID_SCHEMA',
    });
  }

  const allowedPriorities = new Set(['critical', 'high', 'medium', 'low']);
  const taskSuggestions: {
    title: string;
    description: string;
    effort: string;
    priority: 'critical' | 'high' | 'medium' | 'low';
  }[] = [];

  if (Array.isArray(obj.taskSuggestions)) {
    for (const item of obj.taskSuggestions) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const t = item as Record<string, unknown>;
      const title = typeof t.title === 'string' ? sanitizeOutputText(t.title, 160) : '';
      if (!title) continue;
      const rawPriority = typeof t.priority === 'string' ? t.priority.toLowerCase() : 'medium';
      taskSuggestions.push({
        title,
        description:
          typeof t.description === 'string' ? sanitizeOutputText(t.description, 400) : '',
        effort: typeof t.effort === 'string' ? sanitizeOutputText(t.effort, 24) : '4h',
        priority: (allowedPriorities.has(rawPriority) ? rawPriority : 'medium') as
          | 'critical'
          | 'high'
          | 'medium'
          | 'low',
      });
      if (taskSuggestions.length >= 6) break;
    }
  }

  return {
    executiveSummary,
    evidence: sanitizeStringList(obj.evidence, 8, 300),
    assumptions: sanitizeStringList(obj.assumptions, 8, 300),
    risks: sanitizeStringList(obj.risks, 8, 300),
    recommendationNotes: sanitizeStringList(obj.recommendationNotes, 6, 320),
    taskSuggestions,
  };
}
