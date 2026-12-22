# Janaseva AI

Janaseva AI is a Kannada-first demonstration application for organizing the
review of Karnataka income-certificate applications. It gives officers a
shared workspace for application records, document checks, field verification,
final review, reports, and recorded activity.

> **Demonstration only.** This is not an official Karnataka government portal,
> does not connect to government systems, and must not be used to process real
> applications. Seed and fixture records are synthetic.

## Live deployment

**Production app:** [https://janaseva-ai-mu.vercel.app](https://janaseva-ai-mu.vercel.app)

The app is deployed on Vercel as three services: a Next.js frontend, a NestJS
REST API, and a private FastAPI AI service. The production database is hosted
on Neon and contains synthetic demo data; private document uploads use Vercel
Blob. The Vercel project uses Node.js 24.x for the backend. The live
Groq-powered Kannada/English analysis flow has been confirmed working.

The AI provider is **Groq** (not xAI's Grok); the configured model is
`qwen/qwen3.8-27b`. API keys and service credentials are configured as server
environment variables and are not stored in this repository. See
[Deployment configuration](#vercel-multi-service-deployment-configuration)
for the service routing and environment setup.

## What problem does it demonstrate?

Paper files, repeated document requests, disconnected field reports, and
unclear handoffs can make it difficult for staff to tell what an application
needs next. Janaseva AI demonstrates a structured workflow and a shared record
of document versions, verification actions, field reports, review decisions,
and history. It is a take-home assignment prototype, not a measured
government-service improvement.

The interface is intended for caseworkers, field-level VA/RI officers,
authorized reviewing officers, and administrators. Citizens are potential
beneficiaries of clearer status and follow-up information; **there is no
citizen-facing application portal or application-submission flow**.

## Features and implementation status

| Area                           | Current implementation                                                                                                                                                                                                                                          |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dashboard and application list | Dashboard summaries, attention items, activity widgets, searchable/paged applications and workflow filters.                                                                                                                                                     |
| Application workspace          | Loads application details and joins document, field, history, Final Review, and AI panels. Some demonstration presentation state is client-side.                                                                                                                |
| Document verification          | Uploads PDF/JPEG/PNG files up to 10 MB, stores version metadata, previews files, records verify/reject/replacement/missing-document actions, and recalculates application status.                                                                               |
| Field verification             | Supports assignment, scheduling/rescheduling, starting visits, draft reports, checklist submission, follow-up, and activity history. Its “assist” endpoint is deterministic demonstration guidance, not the Groq model.                                         |
| Final Review                   | Calculates blockers and supports `APPROVE`, `REJECT`, and `RETURN_FOR_CORRECTION` for authorized officers/admins. Decision and status update are written in one Prisma transaction. A live database decision has not been independently verified in this audit. |
| Reports and analytics          | Database-backed filters, paged application rows, aggregates, submission trend, and CSV export. Overdue count is not calculated.                                                                                                                                 |
| History                        | Combines persisted document, field, and decision activities with a submission entry derived from the application record. CSV export is available.                                                                                                               |
| AI application analysis        | Groq-backed structured analysis runs through NestJS and FastAPI. The deployed Kannada/English flow has been confirmed working; see [AI analysis](#ai-application-analysis).                                                                                   |
| Language                       | Kannada is the default; English is supported. Preference is saved in browser local storage and a cookie.                                                                                                                                                        |
| Notifications                  | No notification delivery feature is implemented.                                                                                                                                                                                                                |

This table describes code and the recorded test evidence; it does not certify
production readiness.

## Pages

| Route                    | Purpose                                                                                                    |
| ------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `/`                      | Dashboard overview, summary widgets, attention queue, recent activity, and quick actions.                  |
| `/applications`          | Searchable, sortable, paged application list with workflow filtering.                                      |
| `/document-verification` | Verification queue and document upload/review actions.                                                     |
| `/field-verification`    | Field officer queue and visit/report workflow.                                                             |
| `/final-review`          | Eligibility-aware review queue and officer decision form.                                                  |
| `/reports`               | Filtered reporting, aggregates, trends, and CSV download.                                                  |
| `/history`               | Filtered activity timeline and CSV download.                                                               |
| `/settings`              | Officer/profile and application information presentation; not account provisioning or identity management. |
| `/applications/[id]`     | Workspace for one application, including documents, field work, history, Final Review, and AI analysis.    |

Unknown section names are rendered as not-found pages.

## End-to-end workflow

1. **Application record exists.** There is no intake endpoint. The standard
   seed inserts synthetic applications; the Final Review demonstration
   application is an explicit, optional SQL fixture.
2. **Document review.** A caseworker or other permitted officer inspects
   submitted files and metadata. The service records document versions,
   verifies or rejects versions, marks replacements/missing information, and
   recalculates the application document status.
3. **Field verification.** A caseworker/authorized officer/admin can assign
   and schedule a visit. A VA/RI officer (or an authorized reviewer/admin)
   records a draft checklist/report and submits it. The service checks that
   required documents are verified before visit actions. A report requesting
   follow-up remains in field verification; an otherwise complete submitted
   report can advance the application to `FINAL_REVIEW`.
4. **Final Review.** The backend checks workflow stage, required document
   versions, and the submitted field report/checklist, then returns any
   blockers. `AUTHORIZED_OFFICER` or `ADMIN` can submit an approval, rejection,
   or return-for-correction decision. Reject and return require remarks.
   Approval/rejection move the application to `COMPLETED`; return moves it
   back to `DOCUMENT_VERIFICATION`. A return does not send an applicant
   notification.
5. **History and reporting.** Document and field actions and decisions are
   stored. History reads those events and adds a submission event derived from
   the application row. Reports calculate filtered totals, summaries, and
   trends from the database.
6. **Optional AI assistance.** An officer can request a structured,
   evidence-based summary and suggested questions in Kannada or English. AI
   output does not update the application or make a decision.

The application is a demonstration of a workflow, not an implementation of
official eligibility rules. In particular, Final Review policy should be
confirmed before any real-world use.

## Architecture

```mermaid
flowchart LR
  Browser[Officer browser<br/>Next.js :3001] -->|REST /api, officer auth| Nest[NestJS :3002]
  Nest -->|Prisma| DB[(PostgreSQL :5432)]
  Nest -->|private document storage| Storage[Local disk in development<br/>Private Vercel Blob in deployment]
  Nest -->|internal token, HTTP| FastAPI[FastAPI :8000]
  FastAPI -->|Groq SDK, chat completions| Groq[Groq API<br/>qwen/qwen3.8-27b]
```

The browser calls NestJS, not FastAPI directly. FastAPI is intended to be
reachable only on a private/local network. Docker Compose in this repository
starts PostgreSQL only; it does not containerize or start the application
services.

### Technology stack

- **Frontend:** Next.js App Router, React, TypeScript, Tailwind CSS, Lucide
  icons.
- **Backend:** Node.js, NestJS, TypeScript, REST, Prisma.
- **AI service:** Python, FastAPI, Pydantic, official Groq Python SDK.
- **Database:** PostgreSQL. pgvector is not configured or used.
- **Local infrastructure:** Docker Compose for PostgreSQL.

### Repository structure

```text
frontend/       Next.js pages, dashboard components, API clients, translations
backend/        NestJS modules, Prisma schema/migrations/seed, backend tests
ai-service/     FastAPI app, Groq adapter, Pydantic schemas, Python tests
docs/           Project notes (review for freshness against this README)
qa-output/      Staged QA report, screenshots, and CSV exports
docker-compose.yml
.env.example
README.md
```

The `main` branch is connected to the Vercel project. Keep generated QA
screenshots and CSV exports out of commits unless they have been reviewed for
synthetic data and publication suitability.

## Local prerequisites

- Node.js 22 or later and npm.
- Python 3.11 or later.
- Docker with the Compose plugin.
- A Groq API key only for live AI analysis. Model availability and free-plan
  rate limits are controlled by Groq.

## Environment configuration

Never commit `.env` files or put secrets in frontend variables. The checked-in
templates use placeholders. The root `.gitignore` ignores `.env` files.

| Variable                                            | Service            | Purpose                                                                                                  |
| --------------------------------------------------- | ------------------ | -------------------------------------------------------------------------------------------------------- |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | Docker Compose     | Local PostgreSQL initialization; use local-only credentials.                                             |
| `DATABASE_URL`                                      | Prisma/NestJS      | Application runtime connection (pooled on Neon); local backend reads it from `backend/.env`.             |
| `DATABASE_URL_UNPOOLED`                             | Prisma CLI         | Direct connection for production Prisma migrations; never use it for application runtime traffic.        |
| `PORT`                                              | NestJS             | HTTP port; defaults to `3002` in local instructions.                                                     |
| `FRONTEND_ORIGIN`                                   | NestJS             | Allowed browser CORS origin; local value is `http://localhost:3001`.                                     |
| `AI_SERVICE_URL`                                    | NestJS             | FastAPI base URL; locally `http://127.0.0.1:8000`, injected by the Vercel service binding when deployed. |
| `AI_SERVICE_TOKEN`                                  | NestJS and FastAPI | Shared internal service credential. Generate a separate random value; do not reuse the Groq key.         |
| `AUTH_JWT_SECRET`                                   | NestJS             | At least 32 random bytes; signs short-lived server-side officer sessions.                                |
| `AUTH_JWT_ISSUER`                                   | NestJS             | JWT issuer; defaults to `janaseva-ai-auth`.                                                              |
| `DEMO_MODE`                                         | NestJS             | Explicitly enables public demo-header access. Requires a separate `DEMO_DATABASE_URL`; never point demo mode at production data. |
| `DEMO_DATABASE_URL`                                 | NestJS             | Pooled runtime URL for a separate, pre-migrated database containing synthetic demo data only.            |
| `DOCUMENT_VERIFICATION_DEMO_AUTH_ENABLED`           | NestJS             | Local demo-header auth control. Must be disabled in production.                                          |
| `DOCUMENT_STORAGE_PATH`                             | NestJS             | Private local document directory; defaults to `.private-documents` under the backend working directory.  |
| `DOCUMENT_STORAGE_PROVIDER`                         | NestJS             | Set to `vercel_blob` when using a private Vercel Blob store; local development defaults to disk.          |
| `BLOB_READ_WRITE_TOKEN`                              | NestJS             | Secret read-write token; enable its environment-variable option when connecting the private Blob store.   |
| `NEXT_PUBLIC_API_BASE_URL`                          | Next.js            | Optional local Next.js proxy destination; browser requests use same-origin `/api` paths.                 |
| `NEXT_PUBLIC_DEMO_MODE`                             | Next.js            | Defaults to the clearly labeled public demo session; set `false` to use officer login. |
| `NEXT_PUBLIC_DOCUMENT_VERIFICATION_DEMO_AUTH`       | Next.js            | Enables the development demo header; set to `false` when using a token.                                  |
| `NEXT_PUBLIC_DOCUMENT_STORAGE_PROVIDER`              | Next.js            | Set to `vercel_blob` to upload directly to the configured private Blob store.                            |
| `AI_PROVIDER`                                       | FastAPI            | Active provider; currently `groq`.                                                                       |
| `GROQ_API_KEY`                                      | FastAPI            | Secret Groq API key. Keep server-side only.                                                              |
| `GROQ_MODEL`                                        | FastAPI            | Current model is `qwen/qwen3.8-27b`.                                                                     |
| `GROQ_API_BASE_URL`                                 | FastAPI            | OpenAI-compatible API URL; defaults to `https://api.groq.com/openai/v1`.                                 |

The root `.env.example` contains local-only placeholders. The backend reads
`backend/.env` outside production; production ignores dotenv files and uses the
hosting platform's injected environment. Existing process variables take
precedence over dotenv values. Do not copy the root `.env` into `backend/.env`:
the root file may contain Neon production URLs. Create `ai-service/.env` from
`ai-service/.env.example`. Next.js reads its own environment; if overriding
defaults, place only the two `NEXT_PUBLIC_*` settings in
`frontend/.env.local`. Do not copy database credentials or private tokens into
frontend configuration.

Public demo mode defaults on when `NEXT_PUBLIC_DEMO_MODE` is unset, redirects
the login route directly to the dashboard, and serves local synthetic data when
read-only API requests are unauthorized or unavailable. It is not suitable for
real applicant or government records. Set `NEXT_PUBLIC_DEMO_MODE=false` to
require officer login. Backend demo-header authentication remains disabled
unless `DEMO_MODE=true` is explicitly configured. If enabled, the backend
additionally requires `DEMO_DATABASE_URL` and refuses to start if it points to
the same host and database as `DATABASE_URL`. Use a separately provisioned,
pre-migrated database containing synthetic data only. This repository does not
provision or seed the demo database automatically.

PrismaService uses `DATABASE_URL` at runtime. For production migrations, set
`DATABASE_URL_UNPOOLED` in the migration environment; `prisma migrate` uses
that direct URL and fails safely if it is missing in production. Local Prisma
migrations use `DATABASE_URL` unless a local `DATABASE_URL_UNPOOLED` is set.
Prisma generation and non-migration CLI commands use `DATABASE_URL`.

## Local setup

### 1. Configure and start PostgreSQL

From the repository root:

```bash
docker compose --env-file .env.example up -d postgres
```

Create the backend's local environment file from the placeholder template if
one does not already exist. Keep its local database settings aligned with the
Compose values:

```bash
cp -n .env.example backend/.env
```

The Compose service exposes PostgreSQL on `localhost:5432` and persists data
in the `postgres_data` named volume.

### 2. Install, migrate, seed, and start NestJS

```bash
cd backend
npm ci
npm run prisma:generate
npm run prisma:migrate:deploy
npm run prisma:seed
npm run start:dev
```

The normal seed inserts synthetic users, income-certificate requirements, and
application records. It does **not** make an eligible Final Review example.
To add the isolated local review example after migrations and seed, run this
from `backend/`:

```bash
npx prisma db execute --file prisma/fixtures/final-review-demo.sql
```

Use the fixture only with a disposable local/demo database. It is not run by
migrations or by the normal seed.

### 3. Install and start the frontend

In another terminal:

```bash
cd frontend
npm ci
npm run dev
```

Open <http://localhost:3001>.

### 4. Install and start FastAPI

Create `ai-service/.env` using `ai-service/.env.example`, configure the Groq
key locally, and set the same `AI_SERVICE_TOKEN` as in `backend/.env`.
From the repository root:

```bash
cd ai-service
python3.11 -m venv .venv
source .venv/bin/activate
python -m pip install -e ".[dev]"
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

FastAPI binds to loopback in this development command; do not expose it
directly to the public internet.

## Local URLs and health checks

| Service                        | Local address              | Health/check                                                                         |
| ------------------------------ | -------------------------- | ------------------------------------------------------------------------------------ |
| Next.js frontend               | <http://localhost:3001>    | No dedicated health endpoint.                                                        |
| NestJS backend                 | <http://localhost:3002>    | `GET http://localhost:3002/health` also checks PostgreSQL.                           |
| PostgreSQL                     | `localhost:5432`           | Compose `pg_isready` health check.                                                   |
| FastAPI                        | `http://127.0.0.1:8000`    | `GET http://127.0.0.1:8000/health`.                                                  |
| FastAPI provider configuration | FastAPI `/provider-status` | Requires `X-Janaseva-AI-Service-Token`; `CONFIGURED` is not a live-generation check. |

## Authentication and demo access

In non-production development, the frontend sends the demo-auth header by
default unless `NEXT_PUBLIC_DOCUMENT_VERIFICATION_DEMO_AUTH=false`. NestJS
accepts it only outside production and resolves a seeded active user. The
normal demo identity is a caseworker; Final Review provides a reviewer/admin
selection for its demo decision actions. The caseworker cannot submit a final
decision.

Officers sign in at `/login` with provisioned credentials. NestJS verifies
Argon2id password hashes and stores revocable session IDs in PostgreSQL. The
signed eight-hour session is delivered only in an HttpOnly, SameSite=Lax
cookie (Secure in production); API handlers re-check the session and current
officer status and role. Login attempts are limited using a PostgreSQL-backed
15-minute window. State-changing requests require the configured
`FRONTEND_ORIGIN`; configure it to the exact production app origin. Demo-header
authentication remains available only for local development and is always
rejected in production.

After applying the authentication migration, provision the reviewer
interactively against an existing active `AUTHORIZED_OFFICER` user:

```bash
cd backend
npm run auth:provision-reviewer
```

The command requests the officer ID and username, then prompts for the new
password without echoing it. It does not create users or run automatically.
Keep `AUTH_JWT_SECRET` and database credentials in the hosting platform's
server-side environment settings. AI analysis remains advisory; final decisions
are available only to `AUTHORIZED_OFFICER` and `ADMIN` officers.

For isolated local testing only, `npm run auth:provision-local-demo` targets
the existing local `demo-authorized-officer` record and requires a loopback
database plus an explicit confirmation. It accepts a short password for this
local-only flow; the production provisioning command continues to require at
least 12 characters. Never use a local demo password in production.

## AI application analysis

The request path is:

1. Frontend sends `POST /api/applications/:applicationId/ai-analysis` to
   NestJS.
2. NestJS reads structured application, document, missing-information, and
   field-verification data from PostgreSQL; it excludes selected identity and
   address fields and redacts common identifiers in relevant free text.
3. NestJS calls authenticated FastAPI `POST /analyze/application` with the
   internal service token.
4. FastAPI validates the request, calls Groq chat completions with the
   configured model and structured response schema, then validates the model
   response.
5. NestJS validates the response again; the frontend displays the summary and
   findings. Analysis is not persisted and does not change application status.

The current provider is Groq, model `qwen/qwen3.8-27b`. Qwen instruct settings
are used to avoid spending the output budget on reasoning. The configured
limits are 40 seconds for Groq, 45 seconds for FastAPI, 55 seconds for the
NestJS-to-FastAPI request, and 65 seconds for the frontend; Groq SDK retries
are disabled and the structured response is capped at 1,024 completion
tokens. The provider-status endpoint reports configuration without generating
text unless an explicit connectivity check is requested.

**AI is advisory only.** The authorized officer must independently verify
findings and make the final decision. AI cannot approve, reject, return, or
modify an application. Uploaded document bytes are not sent to Groq.

**Recorded live test evidence:** a synthetic Kannada analysis was successfully
validated locally through the provider, authenticated FastAPI endpoint,
authenticated NestJS endpoint, and browser Analyze action. The deployed
Groq-powered analysis flow has also been confirmed working. The response
contains the expected summary, missing-information, inconsistency, document,
field, suggested-question, officer-attention, and disclaimer fields. No real
applicant data was used. Automated Python tests mock provider responses and do
not consume Groq quota.

The separate `/api/field-verification/assist` route is deterministic
demonstration guidance, not Groq analysis.

## Tests and checks

There is no root-level test runner. Run the existing service commands:

```bash
# Frontend
cd frontend
npm run lint
npm run format:check
npx tsc --noEmit
npm run build
cd ..

# Backend unit tests, lint, formatting, type check, and build
cd backend
npm test
npm run lint
npm run format:check
npx tsc --noEmit
npm run build
cd ..

# Backend e2e tests (Vitest/Supertest; some providers are mocked)
cd backend
npm run test:e2e
cd ..

# FastAPI
cd ai-service
.venv/bin/ruff check .
.venv/bin/ruff format --check .
.venv/bin/pytest
```

**Latest QA run:** Frontend lint, formatting, TypeScript, and production build
passed. Backend lint, formatting, TypeScript, production build, and unit tests
passed (57 tests); all 9 backend e2e tests passed after updating the stale AI
response fixture to match the current disclaimer contract. FastAPI Ruff lint
and formatting passed, as did all 25 Python tests. A local browser walkthrough
loaded all nine implemented routes at desktop and mobile widths without
horizontal overflow. One real synthetic Kannada analysis returned HTTP 201
and rendered all expected fields and the advisory disclaimer. This does not
replace a complete isolated database workflow test. The browser QA evidence in
`qa-output/reports-history-settings/QA-REPORT.md` is historical manual QA, not
a Playwright suite; review its claims against current behavior before relying
on or publishing it. There is no frontend test script, Playwright config, or
Playwright dependency in the current repository.

Unit tests and mocked e2e tests do not replace an isolated PostgreSQL end-to-end
test or live provider verification.

## Data, storage, and privacy boundaries

PostgreSQL stores application and workflow records, document metadata and
versions, missing-document requests, activity records, field reports, and
decisions. Uploaded file bytes are stored on local disk outside the public web
root. The default local storage path is `backend/.private-documents`; uploads
are limited to PDF/JPEG/PNG and 10 MB. Files are named with generated IDs and
the database stores storage metadata and a checksum.

The local filesystem and PostgreSQL are not a single atomic storage system.
Failed uploads are cleaned up in the handled transaction-failure path, but
database deletion/cascade does not generally remove stored files. There is no
cloud object-storage adapter, malware scanner, or automated orphan-file
cleanup. The seed contains synthetic records and no document file content.

## Safe local QA reset

There is no one-command reset for application data. The normal
`npm run prisma:seed` command is additive: it inserts the synthetic officers,
requirements, and eight sample applications when they are absent, but it does
not remove uploaded files, workflow activity, or test decisions. Running it
again is not a reset.

The optional `backend/prisma/fixtures/final-review-demo.sql` file adds a
separate synthetic Final Review application, four document metadata/version
records, and a field report. Those document versions are metadata-only; the
fixture does not create physical PDFs. The fixture is additive and does not
restore an application that has already received a decision.

To clear QA changes while retaining the seeded demo data:

1. Stop application services so no uploads or workflow actions occur during
   cleanup. Use only a local/disposable demonstration database.
2. Back up PostgreSQL and the configured private document-storage directory
   outside the repository. Verify that both archives can be listed before
   proceeding.
3. Inventory the target application IDs, document/version rows, activity,
   field-verification, and decision records. Preserve the seed applications,
   demo officers, document requirements, submission history, and any fixture
   data you still need.
4. In a database transaction, remove only confirmed QA-created records. For
   each removed document version, remove its physical file by its exact
   `storageKey` only after confirming that no remaining row references it.
   Restore any changed demo application status/stage explicitly; deleting a
   decision row alone does not reset the application.
5. Re-query row counts and application states, then verify that remaining
   storage keys resolve to files and that removed keys have no database
   references.

Never use `DROP DATABASE`, `docker compose down -v`, or a whole-directory
storage deletion as a shortcut. Do not delete the demo users, seed records,
migrations, or the Final Review fixture merely to clear QA activity. There is
no application-submission endpoint in this demonstration, so fresh document
testing uses an existing synthetic application.

## Known limitations and outstanding work

- No citizen-facing application registration, submission, or status portal.
- No production login/token issuer or organization-scoped application access
  boundary. Review role access and record-level authorization before any
  deployment with sensitive data.
- Final Review is implemented and tested with mocked Prisma, but a live
  PostgreSQL decision transaction has not been demonstrated as part of this
  audit. Confirm the exact policy for discrepancy/unavailable field outcomes.
- No malware scanning, retention policy, or cleanup for orphaned uploaded
  files.
- No PostgreSQL backup/restore runbook or production monitoring/alerting.
- Reports do not calculate overdue applications; some dimensions require data
  not currently present in the schema.
- No notification delivery is implemented.
- Demo auth is for non-production only. The profile/sign-out UI is not a
  complete production account/session-management flow.
- pgvector is not configured or used.
- `docs/README.md` contains older statements that conflict with the current
  Groq and Final Review implementation; treat it as stale until reconciled.
- Review any generated QA screenshots or CSV exports for synthetic data and
  suitability before publishing them. The current QA report contains at least
  one claim not supported by current source code.

## Vercel multi-service deployment configuration

The production deployment is live at
[https://janaseva-ai-mu.vercel.app](https://janaseva-ai-mu.vercel.app).
It is connected to `MANASVI011/Janaseva-AI` on GitHub and deployed from the
`main` branch. Vercel reports the production deployment as Ready.

Deployment setup:

- Linked the GitHub repository to the Vercel `janaseva-ai` project and set its
  Node.js runtime to 24.x for the backend.
- Provisioned the Neon Marketplace PostgreSQL resource and migrated and seeded
  a separate synthetic-only demo database.
- Connected private Vercel Blob storage for document uploads.
- Configured the Groq API key, model, internal AI-service token, and other
  required runtime secrets in Vercel's server-side environment settings. Secret
  values are intentionally not recorded here or committed to Git.
- Confirmed the live Groq-powered analysis flow works in Kannada and English.

The root `vercel.json` configures three independently built Vercel services:
`frontend` (Next.js), `backend` (NestJS), and `ai-service` (FastAPI). Public
requests under `/api/` are routed to NestJS; all other paths are routed to
Next.js. FastAPI has no public rewrite and is internal. NestJS calls FastAPI
through the `AI_SERVICE_URL` service binding. The frontend calls the public
same-origin `/api` routes, so it does not need a binding or a public backend
hostname. The backend build runs Prisma client generation before NestJS
compilation. The AI and backend function entrypoints are configured with
maximum durations of 50 and 60 seconds respectively, to accommodate the
existing FastAPI and NestJS timeout budgets. Confirm the selected Vercel plan
supports these limits (Hobby's maximum is 60 seconds).

To try the multi-service project locally, use a Vercel CLI version that
supports Services (48.4.0 or later), link the repository to a Vercel project,
configure the environment variables below, and run:

```bash
vercel dev
```

The deployed project uses a Neon Marketplace PostgreSQL resource. The demo
application is configured to use a separate, migrated database containing
synthetic records only; its setup included the standard seed and the optional
`backend/prisma/fixtures/final-review-demo.sql` Final Review fixture. The
fixture's document entries are metadata only and have no uploaded file
contents. Keep demo data separate from any real or sensitive records.

Connect a **private** Vercel Blob store to the Vercel project and enable
**Add a read-write token env var to this connection**. Vercel then provides
`BLOB_READ_WRITE_TOKEN`, which the authenticated browser-upload route requires.
Set `DOCUMENT_STORAGE_PROVIDER=vercel_blob` for NestJS and
`NEXT_PUBLIC_DOCUMENT_STORAGE_PROVIDER=vercel_blob` for Next.js. The frontend
uploads bytes directly to Blob using a short-lived token issued by the
authenticated NestJS API. The API validates the uploaded file signature and
metadata before storing its reference, and serves previews only through
authenticated API requests. Never use a public Blob store for applicant
documents.

Set `DEMO_MODE=true` and `NEXT_PUBLIC_DEMO_MODE=true` for the public synthetic
demo. Also configure `DATABASE_URL`, `DEMO_DATABASE_URL`,
`DATABASE_URL_UNPOOLED`, `AUTH_JWT_SECRET` (at least 32 random bytes),
`AUTH_JWT_ISSUER`, `AI_SERVICE_TOKEN` (the same secret in NestJS and FastAPI),
`GROQ_API_KEY`, `AI_PROVIDER=groq`, and optional `GROQ_MODEL` and
`GROQ_API_BASE_URL` in the appropriate server environments.
`AI_SERVICE_URL` is injected by the backend-to-AI service binding; do not set
it manually. Frontend API calls use same-origin `/api` paths. No secret belongs
in a `NEXT_PUBLIC_*` variable or in Git. Enter secrets directly in Vercel's
environment-variable settings; do not copy them into the frontend.

The Vercel deployment is configured with the required database, private Blob,
Groq, and internal-service environment variables. Secret values must remain in
Vercel's environment settings and must never be copied into Git or frontend
variables. A recruiter demo must use synthetic records only: this application
does not provide production identity/record-level authorization or malware
scanning. Private Blob storage does not make the app suitable for real
applicant records. Before any sensitive-data production deployment:

1. Configure HTTPS, CORS, a managed database network connection, and the
   correct frontend/API origins.
2. Integrate a trusted officer identity provider/token issuer, disable demo
   auth, and define officer/record-level authorization.
3. Provision managed/private PostgreSQL, secure secrets, run Prisma migrations
   as a release step, and keep demo seed/fixture data out of production.
4. Replace local document storage with durable private storage (or explicitly
   operate and back up a persistent encrypted volume); define retention and
   malware-scanning controls.
5. Add monitoring, service readiness probes, rate-limit visibility, backup
   and restore procedures, rollback steps, and production integration tests.
6. Exercise the service bindings, public rewrites, database migrations, file
   handling, and full workflow in a non-production Vercel deployment.

The production service environment needs the relevant settings listed in
[Environment configuration](#environment-configuration), including
`DATABASE_URL`, `AI_SERVICE_TOKEN`, officer JWT configuration, and Groq
settings if AI is enabled. Set `FRONTEND_ORIGIN` to the deployment origin if
cross-origin requests are used. `AI_SERVICE_URL` is provided by the binding.
Keep all secret values in a deployment secret manager, not in Git or frontend
variables.

## Future improvements

Potential next steps, after security and deployment foundations, include a
validated citizen intake/status flow, production identity integration,
private object storage and scanning, explicit workflow-policy review, real
database integration tests, browser automation, operational observability,
and measurement of the proposed workflow metrics. These are not current
features.

# Janaseva-AI
