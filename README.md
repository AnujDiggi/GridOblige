# GridOblige — Utilities Contract Obligation Tracker (APP-009)

A working, end-to-end prototype built for the **Diggibyte AI Day Hackathon (APP-009: Contract Obligation Tracking Application – Utilities Edition 09)**.

- **Backend:** NestJS (TypeScript) + `class-validator` + Swagger (`/docs`)
- **Frontend:** React + Vite + Tailwind CSS + Recharts + Lucide Icons
- **Data Layer:** Built-in Node 22 SQLite (`node:sqlite`, zero native build setup) organized as **Bronze → Silver → Gold** medallion tables
- **Data Science:** Explainable obligation category classifier + calibrated risk scorer (`ds-weighted-logit-v1.0`) returning exact signal point contributions
- **AI Engine:** Approved policy/contract context retrieval + out-of-scope/prompt-injection guardrail + optional **Gemini / OpenAI / Databricks** LLM adapter with safe deterministic fallback
- **Security & Governance:** Header-based RBAC simulation (`REQUESTER`, `APPROVER`, `AUDITOR`), region-scoped row visibility, human approval gates, deterministic state machine, and append-only audit trail

> **Data Notice:** Uses **100% synthetic utilities sample data** only. No customer, employee, or confidential production data is included.

---

## Quick Start (Reproducible Setup)

**Prerequisites:** Node.js `>= 22.5` (uses built-in `node:sqlite`) and npm.

### 1. Install Dependencies
```bash
npm run install:api
npm run install:web
```

### 2. Run Bronze → Silver → Gold ETL (Optional — auto-runs on API start)
```bash
npm run etl
```
Pass `-- --reset` inside `apps/backend` (`npx ts-node src/etl/run-etl.ts --reset`) to cleanly reset and re-seed the synthetic database.

### 3. Start NestJS API & React UI (two terminals)
```bash
# Terminal 1 — NestJS API on http://localhost:3001 (Swagger at /docs)
npm run dev:api

# Terminal 2 — React + Vite UI on http://localhost:5173
npm run dev:web
```

## Deploy to Databricks Apps

The repository root is the Databricks App source. Build both applications locally, create the app once, sync the source and build output, then deploy:

```powershell
npm run build
databricks apps create gridoblige
databricks sync . "/Workspace/Users/<your-email>/gridoblige" --include "apps/backend/dist/**" --include "apps/web/dist/**"
databricks apps deploy gridoblige --source-code-path "/Workspace/Users/<your-email>/gridoblige"
```

For later releases, rerun the build, sync, and deploy commands; skip `apps create`. Configure `DATABRICKS_HOST` and `DATABRICKS_WAREHOUSE_ID` in the Databricks App environment. Do not upload `.env` files or tokens.

---

## Effort Mix Mapping

| Pillar | Weight | Implementation |
|---|---|---|
| **Development** | **55%** | NestJS REST API (`apps/backend/src/cases`), DTO `ValidationPipe`, `RolesGuard`, deterministic state machine (`workflow.ts`), React UI (`apps/web`), Swagger `/docs` |
| **Data Engineering** | **15%** | Idempotent ETL pipeline (`apps/backend/src/etl/etl.service.ts`) ingesting raw JSON (`bronze`), trimming/normalizing/deduplicating (`silver`), and writing KPI snapshots (`gold`) |
| **Data Science** | **15%** | Explainable classifier & risk scorer (`apps/backend/src/risk/risk.service.ts`) producing `0–100` score, risk band (`LOW/MEDIUM/HIGH/CRITICAL`), and per-signal breakdown |
| **Data Analytics & BI** | **15%** | Interactive BI Dashboard (`DashboardView.tsx`) tracking volumes, status distribution, risk mix, SLA exposure, overdue obligations, avg turnaround time, and stage bottlenecks |

---

## Demo Walkthrough (2–3 Minutes)

1. **BI Dashboard:** Open `http://localhost:5173` as **Contract Manager (`APPROVER`)** to review total obligations, overdue items, SLA exposure, approval bottleneck (`PENDING_APPROVAL`), and Data Engineering lineage (28 raw rows → 27 curated, 1 duplicate removed).
2. **Invalid / Unsupported Request Guardrail:** Go to **Submit Request**, click **Unsupported Request (Guardrail Test)**, and submit → safely blocked with `400 Bad Request`, helpful guidance, and logged in the Audit Trail as `INVALID_REQUEST_BLOCKED`.
3. **RBAC Enforcement:** Switch role (top-right) to **Field Ops Requester (`North Grid`)**:
   - Notice the queue is automatically restricted to `North Grid` records.
   - Try submitting against `CTR-2026-102` (`West Metro`) → blocked with `403 Forbidden` and logged.
   - Submit the valid **Substation DGA Test (North Grid)** preset → AI extracts obligation, retrieves `POL-MNT-03`, DS assigns risk score with factor breakdown, case enters `PENDING_APPROVAL`.
   - Click **Attempt Approve (Test RBAC Block)** → blocked with `403 Forbidden` and logged as `RBAC_TRANSITION_DENIED`.
4. **Human Approval & Completion:** Switch back to **Contract Manager (`APPROVER`)**:
   - Optionally override owner or due date, then click **Approve & Assign** → `APPROVED`.
   - Click **Move to In Progress** → `IN_PROGRESS`.
   - Click **Verify Evidence & Complete** → `COMPLETED`.
   - Review the **Append-Only Case Audit Trail** showing submission, AI suggestion, DS score, RBAC block, human approval, and completion.
5. **Re-check BI Dashboard & Audit Trail:** Confirm completed count, turnaround, guardrail/RBAC block counter, and global audit log update immediately.
6. **Swagger API Explorer:** Open `http://localhost:3001/docs` to inspect and test endpoints directly.

---

## Optional LLM Configuration

Copy `apps/backend/.env.example` to `apps/backend/.env` to plug in a live LLM:
- `LLM_PROVIDER=gemini` | `openai` | `databricks` | `fallback`
- `LLM_API_KEY=<your-key>`
- `LLM_MODEL=<model-name>`
- `LLM_ENDPOINT=<openai-compatible-endpoint>` (required for Databricks Foundation Model Serving)

Even with an LLM enabled, **the AI only proposes** structured fields and next steps; deterministic NestJS rules enforce RBAC, validation, and human approval before any state changes.

---

## Explicit Assumptions & Production / Databricks Path

- **Synthetic Data Only:** All contracts, vendors, owners, policies, and obligations are synthetic.
- **Role Simulation:** Prototype uses `x-user-role` / `x-user-region` HTTP headers for instant demo switching; production replaces `extractUser()` with OIDC/SSO JWT verification.
- **Effort Savings Metric:** Assumes manual email/spreadsheet triage averages ~35 minutes per case vs. ~10 minutes AI-assisted (~0.42 hrs saved/case).
- **Databricks Migration Path:** Local SQLite tables (`bronze_ingest_runs`, `contracts`, `owners`, `policies`, `obligations`, `gold_kpi_snapshots`, `audit_events`) map directly 1-to-1 to Unity Catalog Delta tables via `@databricks/sql`.

---

## Project Structure

```text
AI-Hackathon/
├── apps/
│   ├── backend/                # NestJS API (port 3001)
│   │   ├── data/raw/           # Synthetic Bronze JSON datasets
│   │   └── src/
│   │       ├── ai/             # Guardrail + policy RAG + optional LLM
│   │       ├── audit/          # Append-only audit service
│   │       ├── cases/          # DTOs, workflow state machine, RBAC API
│   │       ├── common/         # RolesGuard, decorator, shared types
│   │       ├── dashboard/      # Operational BI metrics endpoint
│   │       ├── database/       # Built-in node:sqlite schema & wrapper
│   │       ├── etl/            # Bronze -> Silver -> Gold curation script
│   │       ├── reference/      # Contracts, owners, policies, audit routes
│   │       └── risk/           # Explainable DS classifier & scorer
│   └── web/                    # React + Vite + Tailwind + Recharts (port 5173)
│       └── src/components/     # Dashboard, Intake, Queue, Detail, Audit, Arch
└── README.md
```
