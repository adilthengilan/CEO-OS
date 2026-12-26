import type { NextFunction, Request, Response } from 'express';
import { normalizeDivisionScope } from '../../../../shared/domain/isolation';
import { IntelligenceRequestType } from '../../core/ai/types/intelligence';
import type { DivisionScope, IntelligenceRequestBody } from '../../types/api';
import { ValidationError } from '../../utils/errors';

const SAFE_DEPARTMENT_PATTERN = /^[a-z0-9_-]{2,40}$/i;
const ALLOWED_REQUEST_TYPES = new Set<string>(Object.values(IntelligenceRequestType));
const MAX_PROMPT_LENGTH = 2000;

declare global {
  namespace Express {
    interface Request {
      validatedIntelligenceBody?: IntelligenceRequestBody;
    }
  }
}

export function validateIntelligenceRequest(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  const body = req.body as Record<string, unknown> | undefined;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    next(new ValidationError('Request body must be a JSON object.'));
    return;
  }

  const rawPrompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
  if (!rawPrompt) {
    next(new ValidationError('A prompt string is required.', { field: 'prompt' }));
    return;
  }

  if (rawPrompt.length > MAX_PROMPT_LENGTH) {
    next(
      new ValidationError(`Prompt exceeds the ${MAX_PROMPT_LENGTH.toLocaleString()} character boundary.`, {
        field: 'prompt',
      }),
    );
    return;
  }

  let requestType: IntelligenceRequestType = IntelligenceRequestType.BusinessQuestion;
  if (body.requestType !== undefined) {
    if (typeof body.requestType !== 'string' || !ALLOWED_REQUEST_TYPES.has(body.requestType)) {
      next(
        new ValidationError(
          `requestType must be one of: ${Array.from(ALLOWED_REQUEST_TYPES).join(', ')}.`,
          { field: 'requestType' },
        ),
      );
      return;
    }
    requestType = body.requestType as IntelligenceRequestType;
  }

  const rawScope = body.divisionScope;
  let divisionScope: DivisionScope = 'all';
  if (rawScope !== undefined) {
    if (typeof rawScope !== 'string') {
      next(
        new ValidationError('divisionScope must be one of: all, adziink, tamkin_express.', {
          field: 'divisionScope',
        }),
      );
      return;
    }
    const normalized = normalizeDivisionScope(rawScope);
    if (!normalized) {
      next(
        new ValidationError('divisionScope must be one of: all, adziink, tamkin_express.', {
          field: 'divisionScope',
        }),
      );
      return;
    }
    divisionScope = normalized;
  }

  let departmentId: string | undefined;
  if (body.departmentId !== undefined) {
    if (typeof body.departmentId !== 'string' || !SAFE_DEPARTMENT_PATTERN.test(body.departmentId)) {
      next(
        new ValidationError('departmentId contains invalid characters or length.', {
          field: 'departmentId',
        }),
      );
      return;
    }
    departmentId = body.departmentId;
  }

  req.validatedIntelligenceBody = {
    prompt: rawPrompt,
    requestType,
    divisionScope,
    departmentId,
  };
  next();
}
