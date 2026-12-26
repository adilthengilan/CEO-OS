export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly statusLabel:
    | 'error'
    | 'invalid_request'
    | 'not_found'
    | 'unauthorized'
    | 'forbidden';
  public readonly details?: Record<string, string>;

  constructor(params: {
    message: string;
    statusCode: number;
    code: string;
    statusLabel?: AppError['statusLabel'];
    details?: Record<string, string>;
  }) {
    super(params.message);
    this.name = 'AppError';
    this.statusCode = params.statusCode;
    this.code = params.code;
    this.statusLabel = params.statusLabel ?? 'error';
    this.details = params.details;
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: Record<string, string>) {
    super({
      message,
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      statusLabel: 'invalid_request',
      details,
    });
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'API endpoint not found.') {
    super({
      message,
      statusCode: 404,
      code: 'NOT_FOUND',
      statusLabel: 'not_found',
    });
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication is required for this endpoint.') {
    super({
      message,
      statusCode: 401,
      code: 'UNAUTHORIZED',
      statusLabel: 'unauthorized',
    });
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'You do not have permission to perform this action.') {
    super({
      message,
      statusCode: 403,
      code: 'FORBIDDEN',
      statusLabel: 'forbidden',
    });
  }
}
