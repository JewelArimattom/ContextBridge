import {
  type AIPlatform,
  type CodeArtifact,
  type CompressionMode,
  type ContextPackage,
  type Decision,
  type FactItem,
  type MemoryItem,
  type NormalizedMessage,
  type Project,
  type Requirement,
  type TaskItem,
} from "@contextbridge/shared-types";
import {
  buildTransferPrompt,
  sealContextPackage,
} from "@contextbridge/protocol";
import { redactSecrets, type SecretFinding } from "@contextbridge/security";
import { estimateTokens, generateId, sha256Hex } from "@contextbridge/utils";

export interface GenerateContextOptions {
  project: Project;
  sourcePlatform: AIPlatform;
  sourceConversationId: string;
  destinationPlatform: AIPlatform;
  messages: NormalizedMessage[];
  memories?: MemoryItem[];
  compressionMode: CompressionMode;
  tokenBudget: number;
  taskQuery?: string;
  recentMessageCount?: number;
  redactSecretsByDefault?: boolean;
  excludedMessageIds?: string[];
}

export interface GeneratedContextResult {
  package: ContextPackage;
  prompt: string;
  originalTokenEstimate: number;
  optimizedTokenEstimate: number;
  compressionPercent: number;
  remainingBudget: number;
  budgetExceeded: boolean;
  secretFindings: SecretFinding[];
  warnings: string[];
}

const KNOWN_TECH_TERMS = [
  "React",
  "Next.js",
  "TypeScript",
  "JavaScript",
  "Node.js",
  "Python",
  "FastAPI",
  "PostgreSQL",
  "Postgres",
  "pgvector",
  "Redis",
  "MongoDB",
  "SQLite",
  "Prisma",
  "SQLAlchemy",
  "Dexie",
  "IndexedDB",
  "Tailwind",
  "WXT",
  "Vite",
  "Vitest",
  "Playwright",
  "Docker",
  "Kubernetes",
  "GraphQL",
  "Zustand",
  "Supabase",
  "Zod",
  "Ollama",
];

function splitSentences(text: string): string[] {
  return text
    .replace(/```[\s\S]*?```/g, " ")
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.replace(/^[-*]\s+/, "").trim())
    .filter((s) => s.length >= 12 && s.length <= 320);
}

function detectTechStack(messages: NormalizedMessage[]): string[] {
  const combined = messages.map((m) => m.content).join(" ");
  const found: string[] = [];
  for (const term of KNOWN_TECH_TERMS) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`\\b${escaped}\\b`, "i").test(combined)) {
      found.push(term);
    }
  }
  return found;
}

function matchesTaskQuery(text: string, queryTokens: string[]): boolean {
  if (queryTokens.length === 0) return true;
  const lower = text.toLowerCase();
  return queryTokens.some((token) => lower.includes(token));
}

function tokenizeQuery(query?: string): string[] {
  if (!query) return [];
  const stop = new Set([
    "the",
    "and",
    "for",
    "with",
    "this",
    "that",
    "from",
    "into",
    "about",
    "your",
    "have",
    "what",
    "how",
    "continue",
  ]);
  return query
    .toLowerCase()
    .split(/[^a-z0-9_]+/)
    .filter((t) => t.length >= 3 && !stop.has(t));
}

function uniqueByContent<T extends { content: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    const key = item.content.toLowerCase().replace(/\s+/g, " ").trim();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(item);
    }
  }
  return out;
}

/**
 * Deterministic baseline extraction & compression engine (zero API / zero model download).
 * Preserves provenance (sourceMessageIds) and never promotes assistant suggestions to confirmed decisions.
 */
export async function generateContextPackage(
  options: GenerateContextOptions
): Promise<GeneratedContextResult> {
  const excludedSet = new Set(options.excludedMessageIds ?? []);
  const activeMessages = options.messages.filter(
    (m) => !m.excluded && !excludedSet.has(m.id)
  );
  const warnings: string[] = [];
  const allSecretFindings: SecretFinding[] = [];
  const shouldRedact = options.redactSecretsByDefault ?? true;

  const sanitizeText = (text: string): string => {
    const result = redactSecrets(text);
    if (result.findings.length > 0) {
      allSecretFindings.push(...result.findings);
    }
    return shouldRedact ? result.redactedText : text;
  };

  const processedMessages: NormalizedMessage[] = activeMessages.map((m) => ({
    ...m,
    content: sanitizeText(m.content),
    markdown: sanitizeText(m.markdown),
    codeBlocks: m.codeBlocks.map((cb) => ({
      ...cb,
      code: sanitizeText(cb.code),
    })),
  }));

  const originalTokenEstimate = processedMessages.reduce(
    (sum, m) => sum + (m.tokenEstimate ?? estimateTokens(m.markdown || m.content)),
    0
  );

  const queryTokens =
    options.compressionMode === "task" ? tokenizeQuery(options.taskQuery) : [];

  const relevantMessages =
    options.compressionMode === "task" && queryTokens.length > 0
      ? processedMessages.filter(
          (m) =>
            matchesTaskQuery(m.content, queryTokens) ||
            matchesTaskQuery(m.markdown, queryTokens)
        )
      : processedMessages;

  // Extract structured signals deterministically
  const requirements: Requirement[] = [];
  const constraints: FactItem[] = [];
  const confirmedFacts: FactItem[] = [];
  const decisions: Decision[] = [];
  const completedTasks: TaskItem[] = [];
  const pendingTasks: TaskItem[] = [];
  const currentErrors: string[] = [];
  const failedApproaches: string[] = [];
  const openQuestions: string[] = [];
  const codeArtifacts: CodeArtifact[] = [];
  const now = new Date().toISOString();

  const usefulMessages = processedMessages.filter(m =>
    !/^(?:hi|hello|hey|thanks|thank you|good morning|good evening)[.!?\s]*$/i.test(m.content.trim())
  );
  const firstUserMsg = usefulMessages.find((m) => m.role === "user");
  const objective = firstUserMsg
    ? firstUserMsg.content.slice(0, 260)
    : options.project.description || options.project.name;

  for (const msg of relevantMessages) {
    const sentences = splitSentences(msg.content);
    const isUser = msg.role === "user";

    for (const sentence of sentences) {
      if (/\b(?:must|should|need(?:s)? to|require(?:d|ment)?)\b/i.test(sentence)) {
        requirements.push({
          id: generateId("req"),
          content: sentence,
          kind: /\b(?:performance|security|latency|wcag|accessible|privacy|offline)\b/i.test(
            sentence
          )
            ? "nonfunctional"
            : "functional",
          priority: /\bmust\b/i.test(sentence) ? "high" : "medium",
          status: isUser ? "user_confirmed" : "assistant_suggestion",
          sourceMessageIds: [msg.id],
          confidence: isUser ? 0.85 : 0.6,
        });
      } else if (
        /\b(?:do not|don't|never|cannot|without|constraint|limit)\b/i.test(sentence) &&
        isUser
      ) {
        constraints.push({
          id: generateId("con"),
          content: sentence,
          status: "user_confirmed",
          sourceMessageIds: [msg.id],
          confidence: 0.82,
        });
      } else if (
        /\b(?:we decided|let's use|we will use|chosen|selected|approved|switch(?:ing)? to)\b/i.test(
          sentence
        )
      ) {
        decisions.push({
          id: generateId("dec"),
          content: sentence,
          // Never auto-promote an assistant suggestion into an accepted decision
          status: isUser ? "accepted_decision" : "assistant_suggestion",
          sourceMessageIds: [msg.id],
          confidence: isUser ? 0.88 : 0.55,
        });
      } else if (/\b(?:completed|done|fixed|implemented|working now|passed)\b/i.test(sentence)) {
        completedTasks.push({
          id: generateId("task"),
          content: sentence,
          status: "completed",
          sourceMessageIds: [msg.id],
        });
      } else if (/\b(?:todo|pending|next step|still need|remaining|not yet)\b/i.test(sentence)) {
        pendingTasks.push({
          id: generateId("task"),
          content: sentence,
          status: "pending",
          sourceMessageIds: [msg.id],
        });
      } else if (/\b(?:error|exception|traceback|failed with|typeerror|syntaxerror|bug)\b/i.test(sentence)) {
        currentErrors.push(sentence);
      } else if (/\b(?:didn't work|did not work|failed attempt|tried .* but)\b/i.test(sentence)) {
        failedApproaches.push(sentence);
      } else if (sentence.endsWith("?")) {
        openQuestions.push(sentence);
      } else if (isUser && confirmedFacts.length < 8 &&
          /^(?:I (?:am|have|use|prefer)|we (?:are|have|use)|my .+ is|our .+ is)\b/i.test(sentence)) {
        confirmedFacts.push({
          id: generateId("fact"),
          content: sentence,
          status: "user_confirmed",
          sourceMessageIds: [msg.id],
          confidence: 0.72,
        });
      }
    }

    for (const block of msg.codeBlocks) {
      if (!block.code.trim()) continue;
      codeArtifacts.push({
        id: block.id,
        projectId: options.project.id,
        conversationId: options.sourceConversationId,
        messageId: msg.id,
        filePath: block.filePath,
        language: block.language,
        kind: block.kind,
        code: block.code,
        contentHash: await sha256Hex(block.code),
        version: 1,
        pinned: false,
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  // Merge active project memories if provided
  const memoryPreferences: string[] = [];
  for (const mem of options.memories ?? []) {
    if (mem.excludeFromTransfer || mem.status !== "active") continue;
    const safeContent = sanitizeText(mem.content);
    if (mem.category === "user_preference") {
      memoryPreferences.push(safeContent);
    } else if (mem.category === "technical_decision") {
      decisions.push({
        id: mem.id,
        content: safeContent,
        status: "accepted_decision",
        sourceMessageIds: mem.sourceMessageIds,
        confidence: mem.confidence,
      });
    } else if (mem.category === "requirement") {
      requirements.push({
        id: mem.id, content: safeContent, status: "user_confirmed",
        kind: "functional", priority: "medium",
        sourceMessageIds: mem.sourceMessageIds, confidence: mem.confidence,
      });
    } else if (mem.category === "project_fact") {
      confirmedFacts.push({
        id: mem.id,
        content: safeContent,
        status: "user_confirmed",
        sourceMessageIds: mem.sourceMessageIds,
        confidence: mem.confidence,
      });
    }
  }

  const techStack = Array.from(
    new Set([
      ...(options.project.settings.technologyStack ?? []),
      ...detectTechStack(processedMessages),
    ])
  );

  // Select recent messages based on compression mode
  const recentLimit =
    options.compressionMode === "full"
      ? processedMessages.length
      : options.compressionMode === "minimal"
        ? 0
        : options.recentMessageCount ?? 4;
  const history = options.compressionMode === "smart" && usefulMessages.length ? usefulMessages : relevantMessages;
  const recentMessages = recentLimit > 0 ? history.slice(-recentLimit) : [];

  const dedupedReqs = uniqueByContent(requirements).slice(
    0,
    options.compressionMode === "minimal" ? 3 : 10
  );
  const dedupedConstraints = uniqueByContent(constraints).slice(0, 8);
  const dedupedDecisions = uniqueByContent(decisions).slice(
    0,
    options.compressionMode === "minimal" ? 5 : 12
  );
  const dedupedFacts = uniqueByContent(confirmedFacts).slice(
    0,
    options.compressionMode === "minimal" ? 0 : 8
  );
  const dedupedCompleted = uniqueByContent(completedTasks).slice(
    0,
    options.compressionMode === "minimal" ? 3 : 10
  );
  const dedupedPending = uniqueByContent(pendingTasks).slice(0, 10);
  const includedCode =
    options.compressionMode === "minimal" ? [] : codeArtifacts.slice(-6);

  const lastUserMsg = [...usefulMessages]
    .reverse()
    .find((m) => m.role === "user");
  const currentTask =
    options.taskQuery?.trim() ||
    lastUserMsg?.content.slice(0, 220) ||
    dedupedPending.at(-1)?.content ||
    "";

  const summary =
    processedMessages.length === 0
      ? "No captured messages available yet."
      : `Continuing a ${options.sourcePlatform} session (${processedMessages.length} messages) in project "${options.project.name}".`;

  if (allSecretFindings.length > 0) {
    warnings.push(
      `Detected ${allSecretFindings.length} potential secret(s) (${
        shouldRedact ? "redacted by default" : "NOT redacted"
      }). Review before transfer.`
    );
  }

  let pkg: ContextPackage = {
    protocol: "contextbridge-ctp",
    version: "1.0.0",
    packageId: generateId("ctx"),
    createdAt: now,
    source: {
      platform: options.sourcePlatform,
      conversationId: options.sourceConversationId,
      projectId: options.project.id,
    },
    destination: {
      platform: options.destinationPlatform,
    },
    project: {
      name: options.project.name,
      objective,
      description: options.project.description,
      technologyStack: techStack,
    },
    context: {
      summary,
      requirements: dedupedReqs,
      constraints: dedupedConstraints,
      confirmedFacts: dedupedFacts,
      decisions: dedupedDecisions,
      completedTasks: dedupedCompleted,
      pendingTasks: dedupedPending,
      currentTask,
      currentErrors: Array.from(new Set(currentErrors)).slice(-5),
      failedApproaches: Array.from(new Set(failedApproaches)).slice(-4),
      codeArtifacts: includedCode,
      attachments: [],
      userPreferences: memoryPreferences,
      openQuestions: Array.from(new Set(openQuestions)).slice(-5),
      recentMessages,
      nextAction:
        options.taskQuery?.trim() ||
        "Continue from the current task using the provided context.",
    },
    metadata: {
      compressionMode: options.compressionMode,
      originalTokenEstimate,
      optimizedTokenEstimate: 0,
      tokenBudget: options.tokenBudget,
      sourceMessageIds: processedMessages.map((m) => m.id),
      warnings,
    },
  };

  // Optimize against token budget by trimming oldest recent messages and extra code if needed
  let prompt = buildTransferPrompt(pkg);
  let optimizedTokenEstimate = estimateTokens(prompt);

  while (
    optimizedTokenEstimate > options.tokenBudget &&
    pkg.context.recentMessages.length > 0 &&
    options.compressionMode !== "full"
  ) {
    pkg.context.recentMessages = pkg.context.recentMessages.slice(1);
    prompt = buildTransferPrompt(pkg);
    optimizedTokenEstimate = estimateTokens(prompt);
  }

  while (
    optimizedTokenEstimate > options.tokenBudget &&
    pkg.context.codeArtifacts.length > 0 &&
    options.compressionMode !== "full"
  ) {
    pkg.context.codeArtifacts = pkg.context.codeArtifacts.slice(1);
    prompt = buildTransferPrompt(pkg);
    optimizedTokenEstimate = estimateTokens(prompt);
  }

  const budgetExceeded = optimizedTokenEstimate > options.tokenBudget;
  if (budgetExceeded) {
    warnings.push(
      `Estimated context (${optimizedTokenEstimate.toLocaleString()} tokens) exceeds configured budget (${options.tokenBudget.toLocaleString()} tokens). Increase the budget or exclude items.`
    );
  }

  pkg.metadata.optimizedTokenEstimate = optimizedTokenEstimate;
  pkg.metadata.warnings = warnings;
  pkg = await sealContextPackage(pkg);

  const compressionPercent =
    originalTokenEstimate > 0
      ? Math.max(
          0,
          Math.round(
            ((originalTokenEstimate - optimizedTokenEstimate) /
              originalTokenEstimate) *
              100
          )
        )
      : 0;

  return {
    package: pkg,
    prompt,
    originalTokenEstimate,
    optimizedTokenEstimate,
    compressionPercent,
    remainingBudget: options.tokenBudget - optimizedTokenEstimate,
    budgetExceeded,
    secretFindings: allSecretFindings,
    warnings,
  };
}
