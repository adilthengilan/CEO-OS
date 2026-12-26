# CEO OS — API Contracts

All API routes are mounted under `/api` and return `application/json`. Every response carries an `X-Request-Id` header for tracing.

## Standard Error Envelope

Error responses (`400`, `401`, `403`, `404`, `500`) follow a consistent structure (with top-level `status` and `message` preserved for Phase 1 client compatibility):

```json
{
  "status": "invalid_request",
  "message": "A prompt string is required.",
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "A prompt string is required.",
    "requestId": "req_...",
    "details": {
      "field": "prompt"
    }
  }
}
```

## Active Phase 2 Endpoints

### `GET /api/health`

Returns runtime readiness flags without exposing secrets or environment values.

**Response `200 OK`:**

```json
{
  "status": "ok",
  "service": "ceo-os-backend",
  "phase": "phase-2-architecture",
  "timestamp": "2026-12-25T12:00:00.000Z",
  "environment": "development",
  "organizationId": "org-ceo-os-uae",
  "capabilities": {
    "aiOrchestrationKeyPresent": true,
    "autonomousExecutionEnabled": false,
    "firestoreConfigured": false,
    "authProviderConfigured": false,
    "persistenceMode": "browser-local-seed"
  }
}
```

### `GET /api/architecture/readiness`

Returns honest Phase 2 readiness statuses for AI orchestration, cloud persistence, identity, and external connectors, plus read-only counts for agent specs and connector contracts.

**Response `200 OK`:** JSON object with `phase: 2`, `organizationId`, `modules[]`, `agentSpecsCount`, and `connectorContractsCount`.

### `POST /api/intelligence/request`

Server-side orchestration boundary for the **CEO Intelligence** view. Validates input strictly and logs metadata only (never prompt content).

**Request Body:**

```json
{
  "prompt": "Summarize Q4 priorities across Tamkin Express and Adziink.",
  "divisionScope": "all",
  "departmentId": "strategy"
}
```

- `prompt`: required non-empty string, max `2000` characters.
- `divisionScope`: optional `'all' | 'adziink' | 'tamkin'` (defaults to `'all'`).
- `departmentId`: optional alphanumeric identifier (`2–40` chars).

**Response `400 Bad Request`:** Returned for malformed JSON, missing/empty prompt, prompt > `2000` chars, invalid `divisionScope`, or invalid `departmentId`.

**Response `501 Not Implemented`:** Returned when valid — preserves the Phase 1 frontend contract honestly while autonomous AI execution remains disabled:

```json
{
  "status": "orchestration_disabled_phase_1",
  "requestId": "req_...",
  "organizationId": "org-ceo-os-uae",
  "divisionScope": "all",
  "receivedPromptLength": 58,
  "aiKeyConfigured": true,
  "approvalRequired": true,
  "message": "Autonomous AI CEO execution is intentionally disabled in Phase 2..."
}
```

### Unknown `/api/*` Routes

Any unmatched `/api/*` route returns `404 Not Found` using the standard error envelope (`code: "NOT_FOUND"`).

## Planned Phase 3+ Endpoints (Not Implemented)

- `GET /api/workspace/snapshot` — Authenticated tenant/division workspace read.
- `POST /api/tasks` / `PATCH /api/tasks/:id` — Task mutations (`task:mutate`).
- `POST /api/approvals/:id/decision` — Human approval actions (`approval:decide`).
- `POST /api/finance/entries` — Segregated ledger mutations (`financial:mutate`, owner-only + approval gate).
- `GET /api/audit/events` — Paginated read-only audit stream (owner-only).
