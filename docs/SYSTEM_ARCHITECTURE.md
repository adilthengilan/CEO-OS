# CEO OS — System Architecture

CEO OS is an internal, AI-first operating system foundation for managing the **Adziink** (digital marketing and technology services) and **Tamkin Express** (UAE business setup and consultancy) ecosystem toward an **AED 1,000,000** annual revenue target (**AED 83,333/month**).

Phase 2 establishes a clean separation between the React executive workspace, the Node.js + TypeScript backend boundary, future cloud persistence, and future AI orchestration.

## High-Level Topology

```
┌──────────────────────────────────────────────────────────┐
│  React + Vite Frontend  (src/)                           │
│  app/ · components/ · features/ · hooks/ · config/       │
│  services/demo/ (local DEMO DATA) · services/api/ (HTTP) │
└──────────────────────────┬───────────────────────────────┘
                           │  Same-origin /api/* (or Vite proxy via VITE_API_PROXY_TARGET)
┌──────────────────────────▼───────────────────────────────┐
│  Node.js + Express Backend  (server/src/)                │
│  api/middleware/ · api/routes/ · services/               │
│  core/{orchestrator,agents,permissions,approvals,audit}  │
│  integrations/ (disabled contracts) · config/ · utils/   │
└──────────────┬───────────────────────────┬───────────────┘
               │ (Planned Phase 3)         │ (Planned Phase 3+)
┌──────────────▼──────────────┐  ┌─────────▼────────────────┐
│  Cloud Persistence & Auth   │  │  AI Orchestration Engine │
│  (Not connected in Phase 2) │  │  (Disabled HTTP 501 gate)│
└─────────────────────────────┘  └──────────────────────────┘
```

## Runtime Modes

1. **Unified Mode (`server.ts`, port `3000`)**
   - Default runtime for preview and single-service deployment.
   - Mounts `mountApiLayer(app)` from `server/src/app.ts` first, then attaches Vite dev middleware (development) or static `dist/` serving (production).
2. **Standalone API Mode (`server/src/index.ts`, `API_PORT` default `3001`)**
   - Compiles independently via `npm run build:server` (`server/dist/index.js`).
   - Pair locally with Vite by setting `VITE_API_PROXY_TARGET=http://localhost:3001`.

## Frontend Module Layout (`src/`)

- `app/` — `App.tsx`, `ExecutiveShell.tsx`, `WorkspaceContext.tsx`, `ErrorBoundary.tsx`.
- `components/` — `layout/` (`Sidebar`, `TopHeader`), `ui/` (`Primitives`), `charts/` (`chartTheme`).
- `features/` — Domain-isolated views for all 12 core sections plus Settings:
  - `command-center/`, `intelligence/`, `workforce/`, `departments/`, `tasks/` (including `TaskFormDrawer`), `strategy/`, `sales/`, `clients/`, `finance/`, `knowledge/`, `automation/`, `approvals/`, `settings/`.
- `services/api/` — Typed HTTP clients (`client.ts`, `healthApi.ts`, `intelligenceApi.ts`).
- `services/demo/` — Clearly separated demo dataset (`demoData.ts`) and `LocalDemoRepository` (`demoRepository.ts`).
- `config/` — `appConfig.ts` (tenant ID, storage key, mode) and `permissions.ts` (frontend UI capability gates).
- `hooks/` — `useWorkspace.ts`, `useBackendHealth.ts`.
- `types/` & `utils/` — Shared domain interfaces and AED/label formatters.

## Backend Module Layout (`server/src/`)

- `api/middleware/` — `requestId.ts`, `securityHeaders.ts`, `authBoundary.ts`, `validateRequest.ts`, `errorHandler.ts`.
- `api/routes/` — `healthRoutes.ts`, `architectureRoutes.ts`, `intelligenceRoutes.ts`.
- `core/permissions/rbacPolicy.ts` — Authoritative role/permission checks separating financial mutations from task updates.
- `core/approvals/approvalPolicy.ts` — Fail-closed human approval gate for external and financial actions.
- `core/audit/auditService.ts` — Append-only audit interface (in-memory buffer in Phase 2).
- `core/agents/agentRegistrySpec.ts` — Read-only specs for future agents (`executionEnabled: false`).
- `core/orchestrator/orchestratorBoundary.ts` — Safe boundary returning HTTP `501`.
- `services/intelligenceService.ts` — Orchestrates permission check, boundary response, and metadata-only audit event.
- `integrations/connectorContracts.ts` — Typed, disabled contracts for CRM, accounting, ads, and messaging.

## Key Boundary Rules

- Frontend code never imports `server/` modules or reads private API keys.
- `tsconfig.json` excludes `server/`, and `server/tsconfig.json` typechecks the backend strictly with Node types.
- `DEMO DATA` stays strictly inside `src/services/demo/` behind the repository interface so cloud persistence can replace it without rewriting feature views.
