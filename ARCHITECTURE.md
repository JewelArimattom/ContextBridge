# ContextBridge — System Architecture

> **Status**: Living document (Milestone 1 — Foundation)
> **Tagline**: Switch your AI, not your workflow.
> **Source of Truth**: [SPECIFICATION.md](./SPECIFICATION.md)

## 1. Architectural Principles

1. **Local-First & Privacy-First**: The browser extension operates completely offline from the ContextBridge backend. IndexedDB (via Dexie.js) is the primary source of truth for local-only users. No account, paid API, or cloud sync is required for core capture, storage, compression, or transfer.
2. **Modular Adapter Isolation**: Platform-specific DOM logic lives exclusively inside `packages/adapters`. Core engines (`capture-engine`, `context-engine`, `memory-engine`, `transfer-engine`) never depend on CSS selectors or platform internals.
3. **Strict Type Safety & Runtime Validation**: TypeScript `strict` mode everywhere. All cross-boundary data (extension messages, imports, Context Transfer Protocol packages, storage writes, API payloads) is validated at runtime with Zod schemas (and Pydantic on the FastAPI backend).
4. **Deterministic Baseline**: Context extraction, compression, secret detection, and search work deterministically with zero AI model downloads or external API calls. Local AI (Transformers.js) and external BYO APIs are strictly opt-in.
5. **User Control & Prompt Injection Safety**: Captured conversations and tool outputs are treated as untrusted reference data. Context insertion never auto-sends without user review and explicit confirmation. Secrets are detected and redacted by default before transfer.
6. **MV3 Resilience**: Chrome Manifest V3 service workers are ephemeral. All durable state is persisted to IndexedDB (`contextbridge_db`) and lightweight config to `chrome.storage.local` (`contextbridge_settings`). No large conversation histories are stored in `chrome.storage.local`.

## 2. High-Level Data Flow

```text
AI Platform DOM (ChatGPT / Claude / Gemini / DeepSeek)
    │
    ▼
Content Script (apps/extension/entrypoints/content/)
    │
    ▼
Platform Adapter (packages/adapters)
    │  Semantic selectors, streaming detection, markdown/code extraction
    ▼
Capture Engine (packages/capture-engine)
    │  Debounce, dedup fingerprints, partial capture tracking
    ▼
Message Normalizer → Zod Validation (packages/shared-types)
    │
    ▼
Local Database — Dexie.js / IndexedDB (packages/storage)
    │  Projects, Conversations, Messages, Snapshots, Memories, Transfers, AuditEvents
    ▼
Context Engine (packages/context-engine)
    │  Secret detection, deterministic extraction, compression, token budget
    ▼
Context Transfer Protocol — CTP v1.0.0 (packages/protocol)
    │  JSON schema, Markdown/Prompt builder, integrity hash
    ▼
Transfer Engine (packages/transfer-engine)
    │  State machine, preview/approval, tab routing, verification, copy fallback
    ▼
Target Platform Adapter → Destination AI Composer (user manually submits)
```

Optional paths (disabled by default):
- **Cloud Sync**: `packages/sync-engine` ↔ `apps/api` (FastAPI + PostgreSQL/pgvector + Redis)
- **Web Dashboard**: `apps/web` (Next.js) — explicitly distinguishes cloud-synced data from extension-local IndexedDB
- **Developer MCP**: `apps/mcp-server` — read-only by default, project-scoped authorization

## 3. Monorepo Layout

```text
contextflow/ (package scope: @contextbridge/*)
├── apps/
│   ├── extension/                 # WXT + MV3 + React 19 + Tailwind CSS + Zustand
│   │   ├── entrypoints/
│   │   │   ├── background.ts      # MV3 service worker (message router, state hydration)
│   │   │   ├── popup/             # Compact popup UI (active session, quick actions)
│   │   │   ├── sidepanel/         # Full side panel workspace (8 nav sections)
│   │   │   ├── options/           # Comprehensive settings page (6 sections)
│   │   │   └── content/           # Content script entrypoint (Milestone 2 activates adapters)
│   │   ├── components/            # Extension-specific UI components
│   │   ├── hooks/                 # React hooks for storage/messaging
│   │   ├── stores/                # Zustand stores
│   │   ├── workers/               # Web Workers (future local AI & heavy indexing)
│   │   └── wxt.config.ts
│   ├── web/                       # Next.js web dashboard (Milestone 7)
│   ├── api/                       # FastAPI backend (Milestone 7)
│   └── mcp-server/                # Optional MCP server (Milestone 8)
├── packages/
│   ├── shared-types/              # Zod schemas, TypeScript domain types, error types, constants
│   ├── utils/                     # Hashing (SHA-256), ID generation, token estimation, safe formatting
│   ├── storage/                   # Dexie.js IndexedDB schema, repositories, migrations, storage stats
│   ├── security/                  # Secret detection/redaction, HTML/XSS sanitization, message validation (M1 base + M3/M9 expand)
│   ├── protocol/                  # CTP v1.0.0 schema & prompt builder (Milestone 3)
│   ├── adapters/                  # AIPlatformAdapter interface, registry, platform adapters (Milestone 2)
│   ├── capture-engine/            # Real-time MutationObserver & dedup engine (Milestone 2)
│   ├── context-engine/            # Extraction, compression, token budgeting (Milestone 3)
│   ├── memory-engine/             # Universal memory lifecycle & ranking (Milestone 5)
│   ├── transfer-engine/           # Transfer state machine & composer insertion (Milestone 4)
│   ├── sync-engine/               # Offline queue, cursors, tombstones, E2EE (Milestone 7)
│   └── ui/                        # Shared React UI primitives (Milestone 1+)
├── tests/
│   ├── fixtures/                  # Sanitized HTML fixtures for adapters (Milestone 2)
│   ├── integration/               # Cross-package integration tests
│   └── e2e/                       # Playwright E2E tests (Milestone 4/9)
├── docs/                          # Deep-dive docs added as milestones progress
├── ARCHITECTURE.md
├── IMPLEMENTATION_PLAN.md
├── TASKS.md
└── HANDOFF.md
```

## 4. Shared Package Dependency Graph

```text
@contextbridge/shared-types  (zero internal deps; depends on zod)
        ▲
        ├── @contextbridge/utils      (hashing, IDs, token estimation, dates)
        ├── @contextbridge/security   (secret patterns, redaction, runtime msg guard)
        ├── @contextbridge/storage    (depends on shared-types, utils, dexie)
        ├── @contextbridge/protocol   (M3: depends on shared-types, utils)
        ├── @contextbridge/adapters   (M2: depends on shared-types, utils)
        ├── @contextbridge/ui         (Tailwind + Radix/lucide primitives)
        ▲
        └── apps/extension            (consumes workspace packages)
```

Strict acyclic graph: lower-level packages never import from `apps/*` or higher-level engines.

## 5. Local Database Schema (Dexie.js / IndexedDB)

Database name: `contextbridge_db`, schema version: `1`.

| Table | Primary Key | Indexes | Purpose |
| --- | --- | --- | --- |
| `projects` | `id` | `name, archivedAt, pinned, updatedAt, *tags` | Project workspaces grouping conversations, memory, code |
| `conversations` | `id` | `externalId, projectId, platform, captureStatus, updatedAt, createdAt` | Normalized conversation metadata |
| `messages` | `id` | `conversationId, [conversationId+createdAt], role, contentHash, externalId, parentMessageId, branchId` | Individual messages with markdown, code blocks, attachments |
| `contextSnapshots` | `id` | `projectId, conversationId, version, createdAt` | Versioned extracted context snapshots |
| `memoryItems` | `id` | `projectId, category, status, importance, updatedAt, pinned` | Universal memory items with lifecycle state |
| `transfers` | `id` | `sourceConversationId, destinationConversationId, sourcePlatform, destinationPlatform, transferStatus, createdAt` | Transfer history & lineage |
| `attachments` | `id` | `projectId, conversationId, messageId, availabilityStatus` | Attachment metadata & optional local refs |
| `codeArtifacts` | `id` | `projectId, conversationId, language, filePath, contentHash, updatedAt` | Extracted code blocks and versions |
| `embeddings` | `id` | `entityType, entityId, projectId, modelId` | Local vector embeddings (Milestone 6) |
| `preferences` | `key` | `updatedAt` | Key-value persisted preferences mirror |
| `syncQueue` | `id` | `entityType, entityId, operation, status, createdAt` | Offline sync operation queue (Milestone 7) |
| `deletionTombstones` | `id` | `entityType, entityId, deletedAt` | Tracks deletions for sync (Milestone 7) |
| `auditEvents` | `id` | `eventType, entityType, entityId, createdAt` | Privacy-safe local audit log (no raw content/secrets) |

### Extension Storage (`chrome.storage.local`)
Only lightweight configuration (`UserPreferences`) is stored in `chrome.storage.local` under key `contextbridge:preferences:v1`, with a fallback to an in-memory / `localStorage` adapter when running in unit tests or standalone preview.

## 6. Extension Messaging Architecture

Typed runtime message envelope validated with Zod (`ExtensionMessageSchema`):
- `PING` → health check for background worker
- `GET_ACTIVE_TAB_CONTEXT` → returns active tab URL, detected platform capability, and linked conversation summary
- `CAPTURE_CONTROL` → start / pause / resume / stop / exclude current conversation
- `OPEN_SIDEPANEL` → opens Chrome Side Panel for current tab/window
- `OPEN_OPTIONS` → opens full Settings options page
- `PREFERENCES_UPDATED` → notifies listeners that settings changed

All messages validate sender ID (`sender.id === chrome.runtime.id`) before processing.

## 7. Security Boundaries & Error Taxonomy

- Standardized `ContextBridgeError` class with typed `ErrorCode` enum covering all 16 error categories from Section 35 of `SPECIFICATION.md`.
- No `eval`, no remote scripts, restrictive MV3 CSP.
- Minimal permissions in Milestone 1: `storage`, `sidePanel`, `activeTab`, `tabs`. Platform host permissions are declared as `optional_host_permissions` and activated explicitly as adapters are enabled in Milestone 2+.
- Default theme tokens follow clean Linear/Raycast neutral palette with indigo accent (`#4f46e5` / `#6366f1`), accessible contrast (WCAG 2.2 AA), and `prefers-reduced-motion` support.

## 8. Architectural Decision Records (ADRs)

### ADR-001: pnpm Workspaces + Turborepo + TypeScript Strict
- **Decision**: Use `pnpm` workspaces (v11) with `turbo` task orchestration and shared `tsconfig.base.json` with `strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: false` (practical for React/Zod interop).
- **Rationale**: Fast installs, clean monorepo boundaries, deterministic builds across packages.

### ADR-002: WXT for Manifest V3 Extension
- **Decision**: Use WXT (`wxt` latest stable compatible with React 19 + Vite) for `apps/extension`.
- **Rationale**: First-class MV3 support, TypeScript entrypoints (`popup`, `sidepanel`, `options`, `background`, `content`), automatic manifest generation, and multi-browser output (Chrome/Edge/Firefox).

### ADR-003: Dexie.js over Raw IndexedDB
- **Decision**: Wrap IndexedDB in `Dexie` v4 inside `@contextbridge/storage` with explicit versioned schemas and repository classes.
- **Rationale**: Strong TypeScript typing, clean transaction APIs, schema migration support, and works cleanly with `fake-indexeddb` in Vitest Node environments.

### ADR-004: Internal Packages Built via TypeScript Exports / Source Entrypoints
- **Decision**: Configure internal workspace packages with direct TypeScript source exports for bundler consumption (WXT/Vite/Vitest) alongside `typecheck` scripts running `tsc --noEmit`.
- **Rationale**: Eliminates stale `dist/` mismatches during rapid milestone iteration while preserving strict type-checking and clean package boundaries.

### ADR-005: No Paid APIs or Account Required for Core Flows
- **Decision**: All core schemas, local database, deterministic settings, and future capture/context/transfer engines operate 100% locally. Cloud sync (`apps/api`, `packages/sync-engine`) is isolated and disabled by default.

### ADR-006: pnpm v11 Build Verification & Windows Tooling
- **Decision**: Pin `@esbuild/win32-x64@0.28.2` as a root devDependency so Vitest runs cleanly when pnpm ignores postinstall build scripts. Run `wxt build` from `apps/extension` so PostCSS resolves the app-local `tailwind.config.js` accurately.
- **Note**: `vitest.config.ts` aliases `@contextbridge/*` directly to each package's `src/index.ts`.

### ADR-007: Isolated BaseDOMPlatformAdapter & Honest Capability Status
- **Decision**: Primary adapters (`ChatGPTAdapter`, `ClaudeAdapter`, `GeminiAdapter`, `DeepSeekAdapter`) extend `BaseDOMPlatformAdapter` with semantic/accessibility selectors, fallbacks, and markdown/code extraction. All 4 adapters are marked `experimental` (not `supported`) until manually verified against live signed-in platform sessions.
- **Capture Invariant**: `ConversationCaptureEngine` never silently claims `complete` capture; initial DOM snapshots default to `partial` completeness and deduplicate strictly by external ID or position-aware SHA-256 fingerprint.

### ADR-008: Deterministic Context Engine & Prompt Injection Boundary
- **Decision**: Baseline context extraction runs 100% deterministically in `@contextbridge/context-engine` with zero AI APIs. Assistant-authored statements matching decision phrases are tagged `assistant_suggestion` (never auto-promoted to `accepted_decision`).
- **Safety Boundary**: `@contextbridge/protocol`'s `buildTransferPrompt` always emits an explicit untrusted-data separation preamble before quoted conversation history. Secrets detected by `@contextbridge/security` are redacted by default and surfaced as warnings.

### ADR-009: Explicit Approval Guard & Never-Auto-Send Transfers
- **Decision**: `@contextbridge/transfer-engine` enforces an explicit transition graph where `executeApprovedTransfer` refuses any state other than `approved`. Destination insertion always populates the composer without clicking Send, verifies the inserted text, retries once, and falls back to manual clipboard copy on failure.

### ADR-010: Local BM25 Search & Automatic Artifact Indexing
- **Decision**: `@contextbridge/memory-engine` implements pure TypeScript BM25 ranking with strict project-scope isolation by default (`allowCrossProject: false`), recency/importance/pinned boosts, and superseded penalties. `persistCaptureBatch` automatically indexes code blocks into `codeArtifacts` and attachment metadata into `attachments` (never fabricating inaccessible file contents).

### ADR-011: Opt-In Hybrid Retrieval & Authorized External AI
- **Decision**: `@contextbridge/ai-engine` keeps zero mandatory model downloads or heavy ML runtime dependencies. `hybridSearch` combines normalized BM25 lexical scores with cosine similarity when local embeddings are provided and falls back cleanly to BM25-only. `invokeExternalProvider` enforces `userAuthorized: true` before issuing any network request and never logs or persists API keys.

### ADR-012: Optional Cloud Sync, Conflict Transparency & E2EE
- **Decision**: `@contextbridge/sync-engine` enforces explicit conflict reporting (`reconcileRecordVersions` never silently discards concurrent edits) and provides optional client-side AES-256-GCM encryption with PBKDF2-SHA256 key derivation. `apps/api` is a FastAPI backend with strict bearer-derived ownership scoping, paired with `docker-compose.yml` (`pgvector/pgvector:pg16`, `redis:7-alpine`). `apps/web` explicitly notes that hosted dashboards cannot read extension-local IndexedDB across origins.

### ADR-013: Read-Only Project-Scoped MCP Tool Layer
- **Decision**: `apps/mcp-server` exposes read-only tools strictly gated by `authorizedProjectIds`, redacts secrets on every serialized response, caps response size (`maxContextChars`), and flags every output with `untrustedReferenceData: true`.

