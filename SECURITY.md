# Security & Privacy Policy (Engineering Baseline)

## Core Guarantees
1. **Local-First by Default**: Core capture, storage, context generation, search, and transfer work 100% locally in IndexedDB without any cloud account or ContextBridge backend connectivity.
2. **Minimal Extension Permissions**: Manifest V3 requests only `storage`, `sidePanel`, `activeTab`, and `tabs`. AI platform host permissions are declared under `optional_host_permissions`.
3. **Strict Runtime Message Validation**: Every message entering the background service worker is validated against `ExtensionMessageSchema` (Zod) and checked for `sender.id === chrome.runtime.id`.
4. **Prompt Injection Defense**: Historical conversations, tool outputs, and imported content are treated strictly as untrusted reference data. `@contextbridge/protocol`'s `buildTransferPrompt()` prepends an explicit separation notice.
5. **Best-Effort Secret Redaction**: `@contextbridge/security` scans for likely API keys, tokens, private keys, database connection strings, and hardcoded passwords before transfer preview and redacts them by default. This scan is best-effort and not a guarantee.
6. **User Control & Never Auto-Send**: Context transfer requires explicit user confirmation and populates the destination composer without clicking Send.
7. **Optional External AI & Cloud Sync**: External AI calls require `userAuthorized: true`. Cloud sync is disabled by default and offers optional client-side AES-256-GCM encryption (`@contextbridge/sync-engine`).

## Reporting Vulnerabilities
Do not open public issues containing raw conversation transcripts, tokens, or credentials. Report security concerns privately to the repository maintainer.
