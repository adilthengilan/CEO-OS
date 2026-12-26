import express, { type Request, type Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mountApiLayer } from './server/src/app';
import { backendConfig } from './server/src/config/env';
import { logger } from './server/src/utils/logger';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Unified runtime bootstrap for port 3000 preview and single-service deployment.
 * API routes, middleware, validation, and policy modules live in server/src/.
 */
async function startServer(): Promise<void> {
  const app = express();
  mountApiLayer(app);

  if (backendConfig.isProduction) {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ status: 'not_found' });
        return;
      }
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = app.listen(backendConfig.port, '0.0.0.0', () => {
    logger.info('server.started', {
      mode: 'unified',
      service: backendConfig.serviceName,
      phase: backendConfig.phase,
      port: backendConfig.port,
      environment: backendConfig.nodeEnv,
      aiOrchestrationKeyPresent: backendConfig.aiOrchestrationKeyPresent,
    });
  });

  const shutdown = (signal: string) => {
    logger.info('server.shutdown_requested', { signal });
    const timer = setTimeout(() => {
      process.exit(0);
    }, 5_000);
    timer.unref();
    server.close(() => {
      clearTimeout(timer);
      logger.info('server.shutdown_complete', { signal });
      process.exit(0);
    });
  };

  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((err) => {
  logger.error('server.start_failed', {
    errorName: err instanceof Error ? err.name : 'UnknownError',
  });
  process.exit(1);
});
