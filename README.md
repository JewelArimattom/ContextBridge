# ContextBridge

**Switch your AI, not your workflow.**

ContextBridge is a local-first, privacy-first browser extension and supporting monorepo that captures accessible AI conversations, extracts structured project context, compresses it to fit token budgets, scans for secrets, and transfers it cleanly between ChatGPT, Claude, Google Gemini, and DeepSeek — with no paid API or account required for core functionality.

## Status Summary
- **Implemented & Tested**: Monorepo foundation, strict Zod schemas, Dexie.js v4 local database (13 tables), security baseline, WXT MV3 extension (popup, 8-tab side panel, 6-section options), primary platform adapters (`experimental` until manually verified on live signed-in platforms), real-time capture engine, CTP v1.0.0 protocol, deterministic context engine (5 compression modes), transfer state machine (approval-gated, never auto-sends), memory engine + BM25 search, optional hybrid retrieval + authorized external AI client, optional sync engine (AES-256-GCM E2EE), FastAPI backend scaffold, Docker Compose, Next.js landing/dashboard scaffold, and read-only MCP tool server.
- **Not Yet Deployed / Verified**: Live signed-in platform DOM verification, PNG store icons, Playwright E2E suite, PostgreSQL/SQLAlchemy/Alembic migration wiring, Supabase OIDC JWT verification, and live Chrome Web Store publication.

## Monorepo Layout
- `apps/extension` — WXT MV3 browser extension (React 19, Tailwind CSS, Zustand)
- `apps/api` — Optional FastAPI cloud sync backend (`Dockerfile` included)
- `apps/web` — Optional Next.js landing page and dashboard scaffold
- `apps/mcp-server` — Optional read-only, project-scoped MCP tool server
- `packages/shared-types` — Zod schemas, domain types, error taxonomy, messaging envelopes
- `packages/utils` — IDs, SHA-256 hashing, position-aware fingerprinting, token estimator
- `packages/security` — Secret detection/redaction, HTML escaping, runtime message guard
- `packages/storage` — Dexie.js IndexedDB schema, repositories, storage stats, preferences
- `packages/adapters` — `ChatGPTAdapter`, `ClaudeAdapter`, `GeminiAdapter`, `DeepSeekAdapter`
- `packages/capture-engine` — Debounced MutationObserver engine & streaming deduplication
- `packages/protocol` — Context Transfer Protocol (CTP v1.0.0) & prompt builder
- `packages/context-engine` — Deterministic extraction, compression, token budget optimizer
- `packages/transfer-engine` — Approval-gated transfer state machine with copy fallback
- `packages/memory-engine` — Memory lifecycle & project-isolated BM25 search
- `packages/ai-engine` — Device capability detection, hybrid search, authorized external AI
- `packages/sync-engine` — Offline queue, conflict detection, optional AES-256-GCM E2EE

## Local Development

### Prerequisites
- Node.js 20+
- pnpm 11+
- Python 3.13+ (optional, for `apps/api`)

### Commands
```bash
# Install workspace dependencies
pnpm install

# Run unit & integration tests (Vitest)
pnpm test

# Build the Chrome MV3 extension
cd apps/extension && npx wxt build
```

### Load Extension in Chrome
1. Open `chrome://extensions`.
2. Enable **Developer mode**.
3. Click **Load unpacked** and select `apps/extension/.output/chrome-mv3`.

### Optional Backend Stack
```bash
docker compose up --build
```

## Known Limitations
- DOM-based capture depends on each AI platform's current UI markup; adapters are marked `experimental` until manually verified on live sessions.
- If a conversation's older messages are not rendered in the DOM, ContextBridge marks it as `partial` rather than claiming complete capture.
- Inaccessible attachments are stored as metadata only and flagged as requiring manual reattachment.
- Secret detection is best-effort and not a guarantee.

## Documentation
- [ARCHITECTURE.md](./ARCHITECTURE.md) — System design, DB schema, and ADRs
- [IMPLEMENTATION_PLAN.md](./IMPLEMENTATION_PLAN.md) — Milestone plan
- [TASKS.md](./TASKS.md) — Progress checklist
- [HANDOFF.md](./HANDOFF.md) — Current state & next steps
- [SECURITY.md](./SECURITY.md) — Security model & privacy guarantees
- [docs/MCP_SETUP.md](./docs/MCP_SETUP.md) — MCP tool integration guide
