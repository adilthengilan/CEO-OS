import { createApiApp } from './app';
import { backendConfig } from './config/env';
import { logger } from './utils/logger';

const app = createApiApp();
const port = backendConfig.standalonePort;

const server = app.listen(port, '0.0.0.0', () => {
  logger.info('server.started', {
    mode: 'standalone-api',
    service: backendConfig.serviceName,
    phase: backendConfig.phase,
    port,
    environment: backendConfig.nodeEnv,
    aiOrchestrationKeyPresent: backendConfig.aiOrchestrationKeyPresent,
  });
});

const shutdown = (signal: string) => {
  logger.info('server.shutdown_requested', { signal });
  const timer = setTimeout(() => process.exit(0), 5_000);
  timer.unref();
  server.close(() => {
    clearTimeout(timer);
    logger.info('server.shutdown_complete', { signal });
    process.exit(0);
  });
};

process.once('SIGTERM', () => shutdown('SIGTERM'));
process.once('SIGINT', () => shutdown('SIGINT'));
