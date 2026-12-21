import {
  ExtensionMessageSchema,
  type ExtensionMessage,
} from "@contextbridge/shared-types";

export type SecretCategory =
  | "api_key"
  | "access_token"
  | "private_key"
  | "password"
  | "connection_string"
  | "auth_header"
  | "env_secret";

export interface SecretFinding {
  category: SecretCategory;
  label: string;
  matchPreview: string;
  startIndex: number;
  endIndex: number;
}

interface SecretRule {
  category: SecretCategory;
  label: string;
  pattern: RegExp;
}

const SECRET_RULES: readonly SecretRule[] = [
  {
    category: "private_key",
    label: "Private Key Block",
    pattern: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----/g,
  },
  {
    category: "api_key",
    label: "OpenAI-style API Key",
    pattern: /\bsk-[A-Za-z0-9_-]{20,}\b/g,
  },
  {
    category: "api_key",
    label: "Anthropic API Key",
    pattern: /\bsk-ant-[A-Za-z0-9_-]{20,}\b/g,
  },
  {
    category: "api_key",
    label: "Google API Key",
    pattern: /\bAIza[0-9A-Za-z_-]{30,40}\b/g,
  },
  {
    category: "access_token",
    label: "GitHub Token",
    pattern: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{25,}\b/g,
  },
  {
    category: "access_token",
    label: "AWS Access Key ID",
    pattern: /\bAKIA[0-9A-Z]{16}\b/g,
  },
  {
    category: "auth_header",
    label: "Bearer Authorization Header",
    pattern: /Authorization\s*:\s*Bearer\s+[A-Za-z0-9._~+/=-]{16,}/gi,
  },
  {
    category: "connection_string",
    label: "Database Connection String",
    pattern: /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis):\/\/[^:\s]+:[^@\s]+@[^\s"']+/gi,
  },
  {
    category: "env_secret",
    label: "Sensitive Environment Variable",
    pattern: /\b(?:API_KEY|SECRET_KEY|ACCESS_TOKEN|AUTH_TOKEN|DATABASE_URL|DB_PASSWORD|PRIVATE_KEY|OPENAI_API_KEY|ANTHROPIC_API_KEY|GEMINI_API_KEY)\s*=\s*["']?[^\s"'\n]{6,}["']?/g,
  },
  {
    category: "password",
    label: "Hardcoded Password",
    pattern: /\b(?:password|passwd|pwd)\s*[:=]\s*["'][^"'\n]{6,}["']/gi,
  },
];

function maskPreview(value: string): string {
  if (value.length <= 8) return "****";
  return `${value.slice(0, 4)}…${value.slice(-3)}`;
}

/**
 * Best-effort secret scanner (Section 31 of SPECIFICATION.md).
 * Does not guarantee detection of all possible secrets.
 */
export function detectSecrets(text: string): SecretFinding[] {
  if (!text) return [];
  const findings: SecretFinding[] = [];
  for (const rule of SECRET_RULES) {
    const regex = new RegExp(rule.pattern.source, rule.pattern.flags);
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      const value = match[0];
      findings.push({
        category: rule.category,
        label: rule.label,
        matchPreview: maskPreview(value),
        startIndex: match.index,
        endIndex: match.index + value.length,
      });
    }
  }
  findings.sort((a, b) => a.startIndex - b.startIndex);
  return findings;
}

/**
 * Redacts detected secrets with stable placeholders.
 */
export function redactSecrets(text: string): {
  redactedText: string;
  findings: SecretFinding[];
} {
  const findings = detectSecrets(text);
  if (findings.length === 0) {
    return { redactedText: text, findings: [] };
  }

  // Merge overlapping spans
  const merged: SecretFinding[] = [];
  for (const finding of findings) {
    const last = merged[merged.length - 1];
    if (last && finding.startIndex <= last.endIndex) {
      if (finding.endIndex > last.endIndex) {
        last.endIndex = finding.endIndex;
      }
    } else {
      merged.push({ ...finding });
    }
  }

  let output = "";
  let cursor = 0;
  for (const span of merged) {
    output += text.slice(cursor, span.startIndex);
    output += `[REDACTED:${span.category.toUpperCase()}]`;
    cursor = span.endIndex;
  }
  output += text.slice(cursor);

  return { redactedText: output, findings: merged };
}

/**
 * Escapes HTML special characters to prevent XSS when displaying untrusted text.
 */
export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Validates runtime messages and sender identity inside the browser extension.
 */
export function validateExtensionMessage(
  rawMessage: unknown,
  senderId: string | undefined,
  expectedExtensionId: string
): { ok: true; message: ExtensionMessage } | { ok: false; error: string } {
  if (!senderId || senderId !== expectedExtensionId) {
    return { ok: false, error: "Untrusted message sender" };
  }
  const parsed = ExtensionMessageSchema.safeParse(rawMessage);
  if (!parsed.success) {
    return { ok: false, error: "Invalid extension message payload" };
  }
  return { ok: true, message: parsed.data };
}
