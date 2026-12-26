import type { NextFunction, Request, Response } from 'express';
import { normalizeDivisionScope } from '../../../../shared/domain/isolation';
import type { DivisionScope } from '../../types/api';
import { ForbiddenError, ValidationError } from '../../utils/errors';

const SAFE_AGENT_ID_PATTERN = /^[a-z0-9-]{3,40}$/;
const MAX_PROMPT_LENGTH = 2000;
const MAX_BRIEFING_AGENTS = 8;

export interface ValidatedConsultBody {
  readonly agentId: string;
  readonly prompt: string;
  readonly divisionScope: DivisionScope;
}

export interface ValidatedBriefingBody {
  readonly divisionScope: DivisionScope;
  readonly prompt?: string;
  readonly agentIds?: readonly string[];
}

export interface ValidatedAnalyzeBody {
  readonly agentId: string;
  readonly prompt?: string;
  readonly divisionScope: DivisionScope;
}

declare global {
  namespace Express {
    interface Request {
      validatedConsultBody?: ValidatedConsultBody;
      validatedBriefingBody?: ValidatedBriefingBody;
      validatedAnalyzeBody?: ValidatedAnalyzeBody;
      validatedAgentIdParam?: string;
      validatedWorkforceDivisionScope?: DivisionScope;
    }
  }
}

function assertOrgNotMismatched(req: Request, rawOrgId: unknown): void {
  if (rawOrgId === undefined) return;
  if (typeof rawOrgId !== 'string' || !rawOrgId.trim()) {
    throw new ValidationError('organizationId must be a non-empty string.', {
      field: 'organizationId',
    });
  }
  const expectedOrg = req.authContext?.organizationId;
  if (expectedOrg && rawOrgId.trim() !== expectedOrg) {
    throw new ForbiddenError('Cross-organization access is not permitted.');
  }
}

function parseDivisionScopeField(raw: unknown): DivisionScope {
  if (raw === undefined) return 'all';
  if (typeof raw !== 'string') {
    throw new ValidationError('divisionScope must be one of: all, adziink, tamkin_express.', {
      field: 'divisionScope',
    });
  }
  const normalized = normalizeDivisionScope(raw);
  if (!normalized) {
    throw new ValidationError('divisionScope must be one of: all, adziink, tamkin_express.', {
      field: 'divisionScope',
    });
  }
  return normalized;
}

function parseOptionalPrompt(raw: unknown): string | undefined {
  if (raw === undefined) return undefined;
  if (typeof raw !== 'string') {
    throw new ValidationError('prompt must be a string.', { field: 'prompt' });
  }
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed.length > MAX_PROMPT_LENGTH) {
    throw new ValidationError(
      `Prompt exceeds the ${MAX_PROMPT_LENGTH.toLocaleString()} character boundary.`,
      { field: 'prompt' },
    );
  }
  return trimmed;
}

function parseRequiredAgentId(raw: unknown, field = 'agentId'): string {
  if (typeof raw !== 'string') {
    throw new ValidationError(`${field} must be a valid string identifier.`, { field });
  }
  const trimmed = raw.trim();
  if (!SAFE_AGENT_ID_PATTERN.test(trimmed)) {
    throw new ValidationError(`${field} contains invalid characters or length.`, { field });
  }
  return trimmed;
}

function ensureJsonObject(body: unknown): Record<string, unknown> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ValidationError('Request body must be a JSON object.');
  }
  return body as Record<string, unknown>;
}

export function validateListAgentsQuery(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  try {
    assertOrgNotMismatched(req, req.query.organizationId);
    const rawScope = req.query.divisionScope ?? req.query.divisionId;
    req.validatedWorkforceDivisionScope = parseDivisionScopeField(rawScope);
    next();
  } catch (err) {
    next(err);
  }
}

export function validateAgentIdParam(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  try {
    assertOrgNotMismatched(req, req.query.organizationId);
    req.validatedAgentIdParam = parseRequiredAgentId(req.params.agentId, 'agentId');
    next();
  } catch (err) {
    next(err);
  }
}

export function validateConsultRequest(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  try {
    const body = ensureJsonObject(req.body);
    assertOrgNotMismatched(req, body.organizationId);
    const agentId = parseRequiredAgentId(body.agentId, 'agentId');
    const prompt = parseOptionalPrompt(body.prompt);
    if (!prompt) {
      throw new ValidationError('A prompt string is required for specialist consultation.', {
        field: 'prompt',
      });
    }
    const divisionScope = parseDivisionScopeField(body.divisionScope ?? body.divisionId);
    req.validatedConsultBody = { agentId, prompt, divisionScope };
    next();
  } catch (err) {
    next(err);
  }
}

export function validateBriefingRequest(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  try {
    const body = req.body === undefined ? {} : ensureJsonObject(req.body);
    assertOrgNotMismatched(req, body.organizationId);
    const divisionScope = parseDivisionScopeField(body.divisionScope ?? body.divisionId);
    const prompt = parseOptionalPrompt(body.prompt);

    let agentIds: string[] | undefined;
    if (body.agentIds !== undefined) {
      if (!Array.isArray(body.agentIds)) {
        throw new ValidationError('agentIds must be an array of agent ID strings.', {
          field: 'agentIds',
        });
      }
      if (body.agentIds.length > MAX_BRIEFING_AGENTS) {
        throw new ValidationError(`agentIds cannot exceed ${MAX_BRIEFING_AGENTS} entries.`, {
          field: 'agentIds',
        });
      }
      const unique = new Set<string>();
      for (const entry of body.agentIds) {
        unique.add(parseRequiredAgentId(entry, 'agentIds'));
      }
      agentIds = Array.from(unique);
    }

    req.validatedBriefingBody = { divisionScope, prompt, agentIds };
    next();
  } catch (err) {
    next(err);
  }
}

export function validateAnalyzeRequest(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  try {
    const agentId = parseRequiredAgentId(req.params.agentId, 'agentId');
    const body = req.body === undefined ? {} : ensureJsonObject(req.body);
    assertOrgNotMismatched(req, body.organizationId ?? req.query.organizationId);
    const divisionScope = parseDivisionScopeField(
      body.divisionScope ?? body.divisionId ?? req.query.divisionScope ?? req.query.divisionId,
    );
    const prompt = parseOptionalPrompt(body.prompt);
    req.validatedAnalyzeBody = { agentId, prompt, divisionScope };
    next();
  } catch (err) {
    next(err);
  }
}
