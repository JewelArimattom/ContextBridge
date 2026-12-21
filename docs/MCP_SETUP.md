# MCP Server Setup (`apps/mcp-server`)

ContextBridge includes an optional, read-only, project-scoped MCP tool module (`apps/mcp-server/src/index.ts`) that allows authorized AI developer clients to query project context safely.

## Exposed Tools (Read-Only by Default)
- `list_projects` — Lists only projects in `authorizedProjectIds`.
- `get_project_context` — Returns the latest saved CTP snapshot for an authorized project.
- `search_project_memory` — Runs project-isolated BM25 search across memories, conversations, messages, and code artifacts.
- `get_code_artifacts` — Returns captured code snippets filtered by optional language.
- `get_context_snapshot` — Fetches a specific CTP snapshot by ID if authorized.

## Security Controls
- Strict Zod argument validation on every tool call.
- Project-level allowlist enforcement (`McpAccessPolicy.authorizedProjectIds`).
- Best-effort secret redaction on all serialized responses.
- Output size capping (`maxContextChars`, default `16000`).
- Every response sets `untrustedReferenceData: true` so consuming agents treat historical context as reference data.

## Status
Core tool execution logic and unit tests are implemented and verified (`apps/mcp-server/src/index.test.ts`). Stdio/HTTP transport wiring for specific MCP clients (Claude Desktop, Cursor, etc.) has not yet been tested end-to-end.
