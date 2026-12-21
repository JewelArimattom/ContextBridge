# ContextBridge — Implementation Plan

> Derived from [SPECIFICATION.md](./SPECIFICATION.md) Section 42.
> Each milestone produces working, tested code before moving to the next.

## Milestone 1: Foundation (Current)
**Goal**: Production-ready monorepo, strict shared types, local IndexedDB layer, security baseline, extension shell (MV3 via WXT), popup, sidepanel, comprehensive settings page, and passing unit tests + build.

**Deliverables**:
- Monorepo setup (`pnpm-workspace.yaml`, `turbo.json`, `tsconfig.base.json`, root `package.json`, `.gitignore`)
- `packages/shared-types`: Zod schemas for all core entities, `AIPlatform`, `NormalizedMessage`, `Project`, `Conversation`, `ContextSnapshot`, `ContextPackage` (CTP), `MemoryItem`, `Decision`, `Requirement`, `Task`, `CodeArtifact`, `Attachment`, `TransferRecord`, `PlatformCapability`, `SyncOperation`, `UserPreferences`, `EmbeddingRecord`, `UsageLimitState`, `ExtensionMessage`, and `ContextBridgeError`
- `packages/utils`: ID generation, SHA-256 content hashing (Web Crypto + deterministic fallback), conservative token estimator, date/formatting helpers, URL platform detector
- `packages/security`: Secret detection/redaction rules baseline, HTML sanitization helper, extension message sender validator
- `packages/storage`: Dexie.js v4 database (`contextbridge_db` v1) with all 13 tables, repositories (projects, conversations, messages, snapshots, memory, transfers, audit), default inbox project creation, storage statistics, full clear/export helpers, and `chrome.storage.local` preferences adapter with fallback
- `apps/extension`: WXT + MV3 + React 19 + Tailwind CSS + Lucide icons + Zustand
  - `background.ts`: Service worker handling typed runtime messages, initialization, and sidepanel behavior
  - `popup/`: Clean compact popup (logo, active platform, capture status, active conversation/project, message & token counts, pause/resume, save context, switch AI, open sidebar, settings)
  - `sidepanel/`: Full sidebar workspace with 8 navigation views (Overview, Conversations, Projects, Memory, Transfer, Code, Files, Settings), responsive narrow layout, real Dexie persistence for creating projects and viewing data
  - `options/`: Full settings page (General, Capture, AI Processing, Memory, Privacy, Advanced) persisted to `chrome.storage.local` and mirrored to DB
  - `content/`: Minimal content script placeholder ready for Milestone 2 adapter mounting
- Unit tests via Vitest covering schemas, hashing, token estimation, secret detection, and Dexie database CRUD/transactions (`fake-indexeddb`)
- Production extension build (`wxt build`) succeeding cleanly

## Milestone 2: Conversation Capture
**Goal**: Modular `AIPlatformAdapter` interface, registry, real DOM adapters for ChatGPT, Claude, Gemini, DeepSeek, MutationObserver capture engine, streaming updates, deduplication, persistence, and adapter fixture tests.

## Milestone 3: Context Engine & CTP
**Goal**: Deterministic extraction (objective, requirements, decisions, tasks, errors, code artifacts), 5 compression modes, token budget optimizer, CTP v1.0.0 schema + prompt builder, context snapshots, interactive preview UI.

## Milestone 4: Cross-Platform Transfer
**Goal**: Transfer state machine, 8-step transfer wizard UI, secret redaction warning before transfer, destination tab routing & composer insertion, verification, manual copy fallback, usage limit detection & nonintrusive banner, transfer history, Playwright E2E tests against controlled fixtures.

## Milestone 5: Project & Memory System
**Goal**: Full project workspace CRUD, merge/archive/pin, universal memory extraction & approval lifecycle, conversation branching & lineage visualization, code artifact library with diffs, attachment metadata manager, local BM25/keyword full-text search.

## Milestone 6: Advanced AI (Optional Opt-in)
**Goal**: Device capability detection, opt-in Transformers.js local embeddings in worker/offscreen context, hybrid semantic + BM25 search, optional summarization, task-focused retrieval, configurable BYO external AI providers (OpenAI-compatible, Anthropic, Gemini, Ollama).

## Milestone 7: Cloud Sync, Backend & Web Dashboard
**Goal**: `apps/api` (FastAPI + SQLAlchemy + Alembic + PostgreSQL/pgvector + Redis), auth/ownership, `packages/sync-engine` (offline queue, cursors, tombstones, conflicts, optional client-side E2EE), `apps/web` (Next.js landing page + dashboard routes).

## Milestone 8: Developer Integrations & MCP Server
**Goal**: `apps/mcp-server` exposing read-only project-scoped ContextBridge tools, config examples, export integrations, supported local AI tooling.

## Milestone 9: Production Readiness
**Goal**: Full automated test sweep (unit/adapter/integration/E2E/security), manual real-platform verification guide, accessibility (WCAG 2.2 AA) & performance audit, CI/CD GitHub Actions, Docker Compose, release ZIP packaging, complete documentation suite.
