import express, { type Request, type Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Health & runtime readiness endpoint (exposes only safe boolean flags, never secrets)
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      service: 'ceo-os-backend',
      phase: 'phase-1-foundation',
      timestamp: new Date().toISOString(),
      environment: isProduction ? 'production' : 'development',
      capabilities: {
        aiOrchestrationKeyPresent: Boolean(process.env.GEMINI_API_KEY),
        autonomousExecutionEnabled: false,
        firestoreConfigured: false,
        persistenceMode: 'browser-local-seed',
      },
    });
  });

  // Honest Phase 1 architecture readiness contract for future backend services
  app.get('/api/architecture/readiness', (_req: Request, res: Response) => {
    res.json({
      phase: 1,
      modules: [
        {
          id: 'ai-orchestration',
          name: 'AI CEO Orchestration Service',
          layer: 'Node.js Backend',
          status: process.env.GEMINI_API_KEY ? 'key_present_awaiting_phase_2' : 'not_configured',
          detail:
            'Autonomous tool calling and multi-agent execution are intentionally disabled in Phase 1. Server-side boundary is active.',
        },
        {
          id: 'cloud-firestore',
          name: 'Cloud Firestore Persistence',
          layer: 'Database',
          status: 'declined_local_mode',
          detail:
            'Running with a replaceable client repository backed by localStorage and clearly labeled development seed data.',
        },
        {
          id: 'firebase-auth',
          name: 'Firebase Authentication & RBAC',
          layer: 'Identity',
          status: 'local_session_preview',
          detail:
            'Using a local role-preview session (Owner / Department Lead / Analyst) until cloud authentication is provisioned.',
        },
        {
          id: 'external-connectors',
          name: 'CRM, Accounting & UAE Operations Sync',
          layer: 'Integrations',
          status: 'blueprint',
          detail:
            'Reserved for Phase 2 backend webhooks and scheduled synchronization.',
        },
      ],
    });
  });

  // Server-side boundary for future CEO Intelligence AI orchestration (no fake AI execution)
  app.post('/api/intelligence/request', (req: Request, res: Response) => {
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    if (!prompt) {
      res.status(400).json({
        status: 'invalid_request',
        message: 'A prompt string is required.',
      });
      return;
    }

    if (prompt.length > 2000) {
      res.status(400).json({
        status: 'invalid_request',
        message: 'Prompt exceeds the 2,000 character Phase 1 boundary.',
      });
      return;
    }

    res.status(501).json({
      status: 'orchestration_disabled_phase_1',
      receivedPromptLength: prompt.length,
      aiKeyConfigured: Boolean(process.env.GEMINI_API_KEY),
      message:
        'Autonomous AI CEO execution is intentionally disabled in Phase 1. This request reached the server-side orchestration boundary safely with no API secrets exposed to the client. Connect the Phase 2 reasoning engine to enable live responses.',
    });
  });

  if (isProduction) {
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CEO OS backend listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start CEO OS server:', err);
  process.exit(1);
});
