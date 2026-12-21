# ContextBridge — Tasks Tracker

> Updated after every milestone. Legend: `[x]` Done, `[/]` In Progress, `[ ]` Pending

## Milestone 1: Foundation
- [x] Read `SPECIFICATION.md` completely and inspect repository/environment
- [x] Create `ARCHITECTURE.md`, `IMPLEMENTATION_PLAN.md`, and `TASKS.md`
- [x] Initialize monorepo (`pnpm-workspace.yaml`, `turbo.json`, `tsconfig.base.json`, root `package.json`, `.gitignore`)
- [x] Create `packages/shared-types` (Zod schemas, domain types, error taxonomy, platform metadata)
- [x] Create `packages/utils` (ID generation, content hashing, token estimator, URL detection)
- [x] Create `packages/security` (secret detection/redaction, HTML sanitizer, message sender validation)
- [x] Create `packages/storage` (Dexie v4 schema with 13 tables, repositories, preferences storage, storage stats)
- [x] Create `apps/extension` (WXT MV3 + React + Tailwind + Zustand)
  - [x] Background service worker (`entrypoints/background.ts`)
  - [x] Popup UI (`entrypoints/popup/`)
  - [x] Side panel UI with 8 navigation views (`entrypoints/sidepanel/`)
  - [x] Options / Settings page with 6 sections (`entrypoints/options/`)
  - [x] Content script scaffold (`entrypoints/content/`)
- [x] Add manifest configuration (minimal permissions + optional host permissions)
- [x] Add Vitest unit tests for `shared-types`, `utils`, `security`, and `storage` (4 files, 14 tests passing)
- [x] Run typecheck, unit tests, and extension production build (all passing)
- [x] Update `ARCHITECTURE.md`, `TASKS.md`, and create `HANDOFF.md`
- [ ] Commit Milestone 1 to Git (waiting for user authorization / `git init`)

## Milestone 2: Conversation Capture
- [x] Create `packages/adapters` with `AIPlatformAdapter` interface, registry, capability detection
- [x] Implement `ChatGPTAdapter`
- [x] Implement `ClaudeAdapter`
- [x] Implement `GeminiAdapter`
- [x] Implement `DeepSeekAdapter`
- [x] Create `packages/capture-engine` (MutationObserver, debouncing, streaming updates, dedup fingerprints, SPA navigation)
- [x] Wire content script capture loop to background & Dexie storage (`persistCaptureBatch`)
- [x] Upgrade Side Panel Conversations view to inspect captured messages
- [x] Add DOM fixture adapter & capture-engine integration tests (6 files, 20 tests passing)
- [x] Update `ARCHITECTURE.md`, `TASKS.md`, and `HANDOFF.md`

## Milestone 3: Context Engine & CTP
- [x] Create `packages/protocol` (CTP v1.0.0 JSON schema, validation, serialization, integrity hash, prompt builder)
- [x] Create `packages/context-engine` (deterministic extraction, 5 compression modes, token budget optimizer, secret scanning)
- [x] Add `saveContextSnapshot` and `listContextSnapshots` in `packages/storage`
- [x] Implement interactive Context Preview UI tabs (Summary, Decisions, Tasks, Code, Prompt, JSON) in Side Panel
- [x] Add unit & integration tests (8 files, 25 tests passing)
- [x] Update `ARCHITECTURE.md`, `TASKS.md`, and `HANDOFF.md`

## Milestone 4: Cross-Platform Transfer
- [x] Create `packages/transfer-engine` (transfer state machine, timeouts, retries, verification, approval guard)
- [x] Implement destination tab routing, composer wait, & verified insertion without auto-sending
- [x] Wire manual copy-to-clipboard fallback when insertion fails
- [x] Add explicit user approval & transfer history UI in Side Panel Transfer tab
- [x] Add `recordTransfer` & `updateTransferStatus` helpers in `packages/storage`
- [x] Add unit & integration tests (9 files, 29 tests passing)
- [x] Update `ARCHITECTURE.md`, `TASKS.md`, and `HANDOFF.md`
- [ ] Playwright E2E suite against controlled fixtures (deferred to Milestone 9 production verification)

## Milestone 5: Project & Memory System
- [x] Full project workspace management (create, delete with safe Inbox reassignment, pin)
- [x] Create `packages/memory-engine` (lifecycle transitions, approval workflow, pinning, categories)
- [x] Implement local BM25 keyword search with project-scope isolation, pinned boost, and superseded penalty
- [x] Auto-index code artifacts and attachment metadata during `persistCaptureBatch`
- [x] Wire live Side Panel **Memory**, **Code**, and **Files** tabs with create/approve/pin/delete/search/copy
- [x] Add unit & integration tests (10 files, 32 tests passing)
- [x] Update `ARCHITECTURE.md`, `TASKS.md`, and `HANDOFF.md`
- [ ] Conversation branching & lineage graph UI (deferred to Web Dashboard / Milestone 7+)

## Milestone 6: Advanced AI
- [x] Device capability detection (`webgpu` / `wasm` / `keyword_only` recommendation)
- [x] Cosine similarity & hybrid semantic + BM25 retrieval (`hybridSearch` with BM25 fallback)
- [x] Configurable external AI provider adapters (OpenAI-compatible, Anthropic, Ollama) with explicit authorization gate
- [x] Add unit tests (11 files, 36 tests passing)
- [x] Update `ARCHITECTURE.md`, `TASKS.md`, and `HANDOFF.md`
- [ ] Optional Transformers.js model download worker (left opt-in to keep MV3 extension lightweight)

## Milestone 7: Cloud Sync, Backend & Web Dashboard
- [x] Implement `packages/sync-engine` (offline queue, exponential retry backoff, version conflict detection, optional AES-256-GCM E2EE)
- [x] Scaffold `apps/api` (FastAPI, Pydantic v2, `/health`, `/ready`, `/api/v1/{auth/me,projects,memory,search,sync/*}`, ownership checks, request IDs, Dockerfile)
- [x] Add `docker-compose.yml` for PostgreSQL (pgvector) + Redis + API
- [x] Scaffold `apps/web` (Next.js landing page & `/dashboard` explicitly distinguishing local-only vs cloud-synced data)
- [x] Run unit tests (12 files, 39 tests passing), typecheck, and Python syntax check
- [ ] Wire SQLAlchemy/Alembic migrations & Supabase OIDC JWT verification (production deployment step)

## Milestone 8: Developer Integrations & MCP Server
- [x] Implement `apps/mcp-server` (read-only, project-scoped tools with strict validation, secret redaction, size caps, and `untrustedReferenceData` flag)
- [x] Write client setup documentation (`docs/MCP_SETUP.md`) and unit tests (`apps/mcp-server/src/index.test.ts`)
- [ ] Stdio/HTTP MCP transport wiring for specific external clients (pending client verification)

## Milestone 9: Production Readiness
- [x] Complete automated unit & integration test suite (13 files, 41 tests passing)
- [x] Add `README.md`, `SECURITY.md`, `docker-compose.yml`, and `.github/workflows/ci.yml`
- [x] Verify MV3 production build (`apps/extension/.output/chrome-mv3`, 890.49 kB)
- [ ] Manual verification checklist on live signed-in AI platforms (ChatGPT, Claude, Gemini, DeepSeek)
- [ ] Playwright E2E suite against controlled fixtures
- [ ] PNG extension icons (`public/icon/{16,32,48,128}.png`) before Chrome Web Store submission
- [ ] PostgreSQL/SQLAlchemy/Alembic migrations & Supabase OIDC JWT verification for cloud deployment
