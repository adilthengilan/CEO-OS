import { Router, type NextFunction, type Request, type Response } from 'express';
import { getSafeAIConfigSummary } from '../../core/ai/config/AIConfig';
import { AI_PROVIDER_REGISTRY } from '../../core/ai/config/AIProviderRegistry';
import { aiJobManager } from '../../core/ai/jobs/AIJobManager';
import { aiUsageTracker } from '../../core/ai/monitoring/AIUsageTracker';
import { getDefaultProviderRateLimitManager } from '../../core/ai/rate-limits';
import { assertPermission } from '../../core/permissions/rbacPolicy';

export const aiStatusRouter = Router();

/**
 * GET /api/ai/provider/status
 * Safe administrative endpoint exposing active AI provider config & runtime rate-limit summary without secrets.
 */
aiStatusRouter.get('/ai/provider/status', (req: Request, res: Response, next: NextFunction) => {
  try {
    assertPermission(req.authContext!, 'workspace:read');
  } catch (err) {
    next(err);
    return;
  }

  try {
    const summary = getSafeAIConfigSummary();
    const rateLimit = getDefaultProviderRateLimitManager().getStatus(
      summary.activeProvider === 'groq' ? 'groq' : 'mock',
    );
    const jobs = aiJobManager.getSummary();

    res.status(200).json({
      status: 'ok',
      ...summary,
      availableProviders: AI_PROVIDER_REGISTRY,
      apiConnectivity:
        summary.activeProvider === 'groq'
          ? summary.groqKeyConfigured
            ? 'configured'
            : 'missing_credentials'
          : 'mock_local',
      rateLimitStatus: rateLimit,
      jobsSummary: jobs,
    });
  } catch (err: unknown) {
    res.status(503).json({
      status: 'misconfigured',
      activeProvider: (process.env.AI_PROVIDER || 'unknown').trim(),
      groqKeyConfigured: Boolean(process.env.GROQ_API_KEY?.trim()),
      fallbackEnabled: String(process.env.AI_FALLBACK_ENABLED || 'false').toLowerCase() === 'true',
      executionEnabled: false,
      toolsEnabled: false,
      message: err instanceof Error ? err.message : 'Invalid AI provider configuration.',
    });
  }
});

/**
 * GET /api/ai/usage/summary
 * Metadata-only AI request usage, token counts, latency, fallback counters, queue & cooldown state.
 */
aiStatusRouter.get('/ai/usage/summary', (req: Request, res: Response, next: NextFunction) => {
  try {
    assertPermission(req.authContext!, 'workspace:read');
    const rateLimit = getDefaultProviderRateLimitManager().getStatus();
    const jobs = aiJobManager.getSummary();
    res.status(200).json({
      mode: 'metadata_only',
      rawPromptsLogged: false,
      ...aiUsageTracker.getSummary(),
      queueLength: rateLimit.queue.queueLength,
      activeJobs: jobs.activeJobs,
      cooldown: rateLimit.cooldown,
      tokenBudget: rateLimit.tokenBudget,
      jobs,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/ai/rate-limits/status
 * Dedicated runtime rate-limit, rolling RPM/TPM token budget, queue, and cooldown observability endpoint.
 */
aiStatusRouter.get('/ai/rate-limits/status', (req: Request, res: Response, next: NextFunction) => {
  try {
    assertPermission(req.authContext!, 'workspace:read');
    const status = getDefaultProviderRateLimitManager().getStatus();
    const jobs = aiJobManager.getSummary();
    res.status(200).json({
      ...status,
      jobs,
    });
  } catch (err) {
    next(err);
  }
});
