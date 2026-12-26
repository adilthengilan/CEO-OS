# CEO OS — Security Model

Phase 2 establishes ten non-negotiable security principles enforced across frontend architecture, backend middleware, and documentation.

## Core Security Principles

1. **No secrets in frontend code**
   - Private keys (such as `GEMINI_API_KEY`) live only in server-side environment variables and never use a `VITE_` prefix.
   - `GET /api/health` exposes only a safe boolean (`aiOrchestrationKeyPresent`).
2. **Backend-only privileged operations**
   - All future AI orchestration, identity verification, financial ledger mutations, and external connectors execute exclusively inside `server/src/`.
3. **Strict input validation**
   - `validateIntelligenceRequest` validates body shape, prompt presence/length (`<= 2000`), `divisionScope` allowlist, and `departmentId` pattern.
   - JSON body size is capped at `1mb`.
4. **Consistent error handling**
   - `errorHandler` maps typed `AppError` instances and unexpected failures to a standardized JSON envelope with a `requestId`. Stack traces and internal errors are never returned to clients.
5. **Demo vs. production data separation**
   - Demo data is isolated under `src/services/demo/` behind the repository boundary, labeled visibly as `DEMO DATA`, and stored separately from any future cloud backend.
6. **Organization & division identity**
   - `organizationId` (`org-ceo-os-uae`) and `division` (`adziink` / `tamkin`) are first-class fields in both frontend config/normalization and backend context/audit records.
7. **Role-based access control (RBAC)**
   - `server/src/core/permissions/rbacPolicy.ts` defines authoritative role permissions (`owner`, `department_lead`, `analyst`).
   - Client-supplied headers (such as custom role or org headers) are never trusted.
   - `requireVerifiedAuth` fails closed (`401`) on future privileged routes until real token verification is enabled.
8. **Financial operations separated from task updates**
   - `financial:mutate` is a distinct capability from `task:mutate` (both in frontend `ROLE_PERMISSIONS` and backend `BACKEND_ROLE_PERMISSIONS`). Only `owner` holds `financial:mutate`; ordinary task workflows cannot alter financial records.
9. **Append-only audit trail**
   - `server/src/core/audit/auditService.ts` records structured metadata events (`requestId`, `organizationId`, `divisionScope`, `actorId`, `action`, `outcome`) without logging raw prompts, secrets, or tokens.
10. **No external actions without explicit human approval**
    - `server/src/core/approvals/approvalPolicy.ts` fails closed: outbound messaging, payments, financial adjustments, contract changes, ad spend edits, and autonomous agent runs all require explicit human approval and remain disabled in Phase 2.

## HTTP & Logging Hardening

- `X-Powered-By` disabled on Express.
- API responses send `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, and `Cache-Control: no-store`.
- CORS allows only explicitly listed origins from `ALLOWED_ORIGINS` (wildcard `*` entries are filtered out).
- `server/src/utils/logger.ts` redacts sensitive keys (`authorization`, `cookie`, `secret`, `token`, `apikey`, `gemini_api_key`, `prompt`).

## Known Phase 2 Limitations (Intentional)

- Identity provider verification is not yet connected (`authenticated: false` on local preview context).
- The backend audit buffer is bounded in-memory (`250` events) until persistent storage is wired.
- Role switching in the frontend Settings view is strictly a local UI preview and grants zero backend privilege.
