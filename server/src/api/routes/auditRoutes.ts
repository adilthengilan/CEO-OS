import { Router, type NextFunction, type Request, type Response } from 'express';
import { auditQueryService } from '../../core/audit/auditService';
import {
  validateAuditEventIdParam,
  validateAuditQueryParams,
} from '../middleware/validateAuditRequest';

export const auditRouter = Router();

const AUDIT_META = {
  mode: 'DEMO_MODE' as const,
  storageMode: 'IN_MEMORY_DEMO_AUDIT' as const,
  persistent: false as const,
  appendOnly: true as const,
};

/**
 * GET /api/audit/events
 * Paginated, filterable, org- and division-isolated audit events.
 * Restricted strictly to owner and ceo roles via audit:read.
 */
auditRouter.get('/audit/events', (req: Request, res: Response, next: NextFunction) => {
  try {
    const filters = validateAuditQueryParams(req);
    const result = auditQueryService.listEvents(req.authContext!, filters);
    res.status(200).json({
      status: 'ok',
      ...AUDIT_META,
      organizationId: req.authContext!.organizationId,
      divisionScope: filters.divisionScope ?? 'all',
      ...result,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/audit/summary
 * Aggregate governance counts and integrity verification status.
 */
auditRouter.get('/audit/summary', (req: Request, res: Response, next: NextFunction) => {
  try {
    const filters = validateAuditQueryParams(req);
    const summary = auditQueryService.getSummary(
      req.authContext!,
      filters.divisionScope,
      filters.requestedOrganizationId,
    );
    res.status(200).json({
      status: 'ok',
      ...AUDIT_META,
      data: summary,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/audit/activity
 * Returns segmented Governance Center timelines (AI activity, workflow approvals,
 * security events, task & strategy mutations) and integrity summary.
 */
auditRouter.get('/audit/activity', (req: Request, res: Response, next: NextFunction) => {
  try {
    const filters = validateAuditQueryParams(req);
    const activity = auditQueryService.getActivity(req.authContext!, filters);
    res.status(200).json({
      status: 'ok',
      ...AUDIT_META,
      data: activity,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/audit/events/:eventId
 * Returns a single immutable audit event within authorized organization & division scope.
 */
auditRouter.get('/audit/events/:eventId', (req: Request, res: Response, next: NextFunction) => {
  try {
    const eventId = validateAuditEventIdParam(req.params.eventId);
    const filters = validateAuditQueryParams(req);
    const event = auditQueryService.getEventById(
      req.authContext!,
      eventId,
      filters.divisionScope,
      filters.requestedOrganizationId,
    );
    res.status(200).json({
      status: 'ok',
      ...AUDIT_META,
      data: event,
    });
  } catch (err) {
    next(err);
  }
});
