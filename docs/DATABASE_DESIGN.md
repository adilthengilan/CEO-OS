# CEO OS — Database Design (Target Schema)

> **Status:** Not connected in Phase 2. Current state runs locally in browser `localStorage` under key `ceo_os_workspace_v2` via `src/services/demo/demoRepository.ts` using clearly labeled demo records.

## Multi-Tenant & Division Scoping Principles

Every persisted document belongs to a tenant organization and carries explicit division scope:

- `organizationId`: string (e.g., `org-ceo-os-uae`)
- `division`: `'adziink' | 'tamkin'` (or `'shared'` / `'all'` where explicitly cross-division)
- `createdAt`, `updatedAt`: ISO-8601 server timestamps
- `createdBy`, `updatedBy`: verified actor UID

## Planned Cloud Collections

| Collection Path | Purpose | Scope | Mutation Policy |
|---|---|---|---|
| `organizations/{orgId}` | Company profile, fiscal year, AED targets | Org | Owner only |
| `organizations/{orgId}/members/{uid}` | Verified user roles (`owner`, `department_lead`, `analyst`) and `allowedDivisions` | Org | Admin / server only |
| `organizations/{orgId}/divisions/{divId}` | Division metadata and revenue targets (`adziink`: 550K, `tamkin`: 450K) | Division | Owner only |
| `organizations/{orgId}/departments/{deptId}` | Department targets, owners, summaries | Division | Owner / assigned lead |
| `organizations/{orgId}/tasks/{taskId}` | Execution tasks, dependencies, verification state | Division | Owner / lead (`task:mutate`) |
| `organizations/{orgId}/goals/{goalId}` | Annual, quarterly, and monthly strategic objectives | Division | Owner / lead (`strategy:mutate`) |
| `organizations/{orgId}/agents/{agentId}` | AI/human workforce directory profiles (specs only) | Division | Owner (`workforce:manage`) |
| `organizations/{orgId}/leads/{leadId}` | Sales leads and qualification status | Division | Sales / owner |
| `organizations/{orgId}/deals/{dealId}` | Opportunities and closed-won deal records | Division | Sales / owner |
| `organizations/{orgId}/clients/{clientId}` | Active client accounts | Division | Lead / owner |
| `organizations/{orgId}/projects/{projectId}` | Client delivery projects and milestones | Division | Lead / owner |
| `organizations/{orgId}/finance_entries/{entryId}` | **Segregated ledger** — revenue, expenses, adjustments | Division | **Owner / server only (`financial:mutate`)** |
| `organizations/{orgId}/knowledge_docs/{docId}` | Playbooks, policies, SOPs | Division | Lead / owner |
| `organizations/{orgId}/approvals/{approvalId}` | Human approval queue for sensitive/external actions | Division | Owner (`approval:decide`) |
| `organizations/{orgId}/decisions/{decisionId}` | Recorded executive decisions vs. drafts | Division | Owner / server |
| `organizations/{orgId}/audit_logs/{eventId}` | **Immutable append-only** security and action trail | Org | Server append-only; no client update/delete |

## Financial Data Segregation

Ordinary task updates (`tasks/*`) cannot modify `finance_entries/*` or revenue rollups. Summary dashboards will consume server-computed projections once cloud persistence is enabled.

## Migration Path From Demo Repository

1. Keep `WorkspaceRepository` contract consistent while introducing a remote implementation alongside `LocalDemoRepository`.
2. Switch repository implementation via `VITE_DATA_MODE` only after server-verified authentication is live.
3. Preserve export/import JSON backup support for safe migration and verification.
