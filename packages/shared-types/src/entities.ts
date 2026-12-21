import { z } from "zod";
import { AIPlatformSchema } from "./platforms";

export const MessageRoleSchema = z.enum(["user", "assistant", "tool", "unknown"]);
export type MessageRole = z.infer<typeof MessageRoleSchema>;

export const TimestampSourceSchema = z.enum(["platform", "observed"]);
export type TimestampSource = z.infer<typeof TimestampSourceSchema>;

export const MessageStatusSchema = z.enum(["streaming", "completed", "edited"]);
export type MessageStatus = z.infer<typeof MessageStatusSchema>;

export const CodeBlockSchema = z.object({
  id: z.string(),
  language: z.string().default("text"),
  code: z.string(),
  filePath: z.string().optional(),
  kind: z
    .enum(["complete_file", "snippet", "patch", "command", "stack_trace", "unknown"])
    .default("unknown"),
});
export type CodeBlock = z.infer<typeof CodeBlockSchema>;

export const AttachmentAvailabilitySchema = z.enum([
  "available_local",
  "metadata_only",
  "requires_reattach",
  "oversized",
  "unavailable",
]);
export type AttachmentAvailability = z.infer<typeof AttachmentAvailabilitySchema>;

export const AttachmentMetadataSchema = z.object({
  id: z.string(),
  projectId: z.string().optional(),
  conversationId: z.string(),
  messageId: z.string().optional(),
  filename: z.string(),
  mimeType: z.string().default("application/octet-stream"),
  sizeBytes: z.number().int().nonnegative().optional(),
  referenceUrl: z.string().optional(),
  availabilityStatus: AttachmentAvailabilitySchema.default("metadata_only"),
  localRef: z.string().optional(),
  createdAt: z.string().datetime(),
});
export type AttachmentMetadata = z.infer<typeof AttachmentMetadataSchema>;

export const NormalizedMessageSchema = z.object({
  id: z.string(),
  externalId: z.string().optional(),
  conversationId: z.string(),
  platform: AIPlatformSchema,
  role: MessageRoleSchema,
  content: z.string(),
  markdown: z.string(),
  codeBlocks: z.array(CodeBlockSchema).default([]),
  attachments: z.array(AttachmentMetadataSchema).default([]),
  links: z.array(z.string()).default([]),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  timestampSource: TimestampSourceSchema.default("observed"),
  parentMessageId: z.string().optional(),
  branchId: z.string().optional(),
  status: MessageStatusSchema.default("completed"),
  tokenEstimate: z.number().int().nonnegative().optional(),
  contentHash: z.string(),
  excluded: z.boolean().default(false),
  metadata: z.record(z.unknown()).default({}),
});
export type NormalizedMessage = z.infer<typeof NormalizedMessageSchema>;

export const ProjectSettingsSchema = z.object({
  instructions: z.string().default(""),
  technologyStack: z.array(z.string()).default([]),
  defaultDestination: AIPlatformSchema.optional(),
  defaultCompressionMode: z
    .enum(["full", "smart", "minimal", "task", "custom"])
    .default("smart"),
  defaultTokenBudget: z.number().int().positive().default(8000),
  cloudSyncEnabled: z.boolean().default(false),
});
export type ProjectSettings = z.infer<typeof ProjectSettingsSchema>;

export const ProjectSchema = z.object({
  id: z.string(),
  name: z.string().min(1).max(160),
  description: z.string().default(""),
  tags: z.array(z.string()).default([]),
  pinned: z.boolean().default(false),
  isDefaultInbox: z.boolean().default(false),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  archivedAt: z.string().datetime().nullable().default(null),
  settings: ProjectSettingsSchema.default({}),
});
export type Project = z.infer<typeof ProjectSchema>;

export const CaptureStatusSchema = z.enum([
  "idle",
  "active",
  "paused",
  "stopped",
  "excluded",
  "error",
]);
export type CaptureStatus = z.infer<typeof CaptureStatusSchema>;

export const CaptureCompletenessSchema = z.enum([
  "complete",
  "partial",
  "unknown",
]);
export type CaptureCompleteness = z.infer<typeof CaptureCompletenessSchema>;

export const ConversationSchema = z.object({
  id: z.string(),
  externalId: z.string().optional(),
  projectId: z.string(),
  parentConversationId: z.string().optional(),
  platform: AIPlatformSchema,
  title: z.string().default("Untitled Conversation"),
  url: z.string().default(""),
  model: z.string().optional(),
  captureStatus: CaptureStatusSchema.default("idle"),
  captureCompleteness: CaptureCompletenessSchema.default("unknown"),
  messageCount: z.number().int().nonnegative().default(0),
  tokenEstimate: z.number().int().nonnegative().default(0),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type Conversation = z.infer<typeof ConversationSchema>;

export const EvidenceStatusSchema = z.enum([
  "user_confirmed",
  "assistant_suggestion",
  "accepted_decision",
  "unconfirmed_assumption",
  "superseded",
  "unresolved",
]);
export type EvidenceStatus = z.infer<typeof EvidenceStatusSchema>;

export const FactItemSchema = z.object({
  id: z.string(),
  content: z.string(),
  status: EvidenceStatusSchema,
  sourceMessageIds: z.array(z.string()).default([]),
  confidence: z.number().min(0).max(1).default(0.7),
});
export type FactItem = z.infer<typeof FactItemSchema>;

export const DecisionSchema = FactItemSchema.extend({
  rationale: z.string().optional(),
  supersededById: z.string().optional(),
});
export type Decision = z.infer<typeof DecisionSchema>;

export const RequirementSchema = FactItemSchema.extend({
  kind: z.enum(["functional", "nonfunctional", "constraint"]).default("functional"),
  priority: z.enum(["high", "medium", "low"]).default("medium"),
});
export type Requirement = z.infer<typeof RequirementSchema>;

export const TaskItemSchema = z.object({
  id: z.string(),
  content: z.string(),
  status: z.enum(["completed", "pending", "in_progress", "blocked"]),
  sourceMessageIds: z.array(z.string()).default([]),
});
export type TaskItem = z.infer<typeof TaskItemSchema>;

export const CodeArtifactSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  conversationId: z.string(),
  messageId: z.string(),
  filePath: z.string().optional(),
  language: z.string().default("text"),
  kind: z
    .enum(["complete_file", "snippet", "patch", "command", "stack_trace", "unknown"])
    .default("unknown"),
  code: z.string(),
  contentHash: z.string(),
  version: z.number().int().positive().default(1),
  pinned: z.boolean().default(false),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type CodeArtifact = z.infer<typeof CodeArtifactSchema>;

export const MemoryCategorySchema = z.enum([
  "user_preference",
  "project_fact",
  "technical_decision",
  "coding_convention",
  "requirement",
  "reference",
  "recurring_instruction",
  "lesson_learned",
  "known_error",
  "completed_milestone",
]);
export type MemoryCategory = z.infer<typeof MemoryCategorySchema>;

export const MemoryStatusSchema = z.enum([
  "candidate",
  "active",
  "updated",
  "superseded",
  "archived",
  "deleted",
]);
export type MemoryStatus = z.infer<typeof MemoryStatusSchema>;

export const MemoryItemSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  scope: z.enum(["project", "global"]).default("project"),
  category: MemoryCategorySchema,
  content: z.string().min(1),
  confidence: z.number().min(0).max(1).default(0.7),
  importance: z.number().min(0).max(1).default(0.5),
  sourceConversationId: z.string().optional(),
  sourceMessageIds: z.array(z.string()).default([]),
  status: MemoryStatusSchema.default("candidate"),
  pinned: z.boolean().default(false),
  excludeFromTransfer: z.boolean().default(false),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type MemoryItem = z.infer<typeof MemoryItemSchema>;

export const CompressionModeSchema = z.enum([
  "full",
  "smart",
  "minimal",
  "task",
  "custom",
]);
export type CompressionMode = z.infer<typeof CompressionModeSchema>;

export const ContextPackageSchema = z.object({
  protocol: z.literal("contextbridge-ctp"),
  version: z.literal("1.0.0"),
  packageId: z.string(),
  createdAt: z.string().datetime(),
  source: z.object({
    platform: AIPlatformSchema,
    conversationId: z.string(),
    projectId: z.string().optional(),
  }),
  destination: z.object({
    platform: AIPlatformSchema,
    model: z.string().optional(),
  }),
  project: z.object({
    name: z.string(),
    objective: z.string().default(""),
    description: z.string().default(""),
    technologyStack: z.array(z.string()).default([]),
  }),
  context: z.object({
    summary: z.string().default(""),
    requirements: z.array(RequirementSchema).default([]),
    constraints: z.array(FactItemSchema).default([]),
    confirmedFacts: z.array(FactItemSchema).default([]),
    decisions: z.array(DecisionSchema).default([]),
    completedTasks: z.array(TaskItemSchema).default([]),
    pendingTasks: z.array(TaskItemSchema).default([]),
    currentTask: z.string().default(""),
    currentErrors: z.array(z.string()).default([]),
    failedApproaches: z.array(z.string()).default([]),
    codeArtifacts: z.array(CodeArtifactSchema).default([]),
    attachments: z.array(AttachmentMetadataSchema).default([]),
    userPreferences: z.array(z.string()).default([]),
    openQuestions: z.array(z.string()).default([]),
    recentMessages: z.array(NormalizedMessageSchema).default([]),
    nextAction: z.string().default(""),
  }),
  metadata: z.object({
    compressionMode: CompressionModeSchema,
    originalTokenEstimate: z.number().int().nonnegative(),
    optimizedTokenEstimate: z.number().int().nonnegative(),
    tokenBudget: z.number().int().positive(),
    sourceMessageIds: z.array(z.string()).default([]),
    warnings: z.array(z.string()).default([]),
    integrityHash: z.string().optional(),
  }),
});
export type ContextPackage = z.infer<typeof ContextPackageSchema>;

export const ContextSnapshotSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  conversationId: z.string(),
  version: z.number().int().positive(),
  summary: z.string(),
  structuredContext: ContextPackageSchema.optional(),
  sourceMessageIds: z.array(z.string()).default([]),
  tokenEstimate: z.number().int().nonnegative().default(0),
  createdAt: z.string().datetime(),
});
export type ContextSnapshot = z.infer<typeof ContextSnapshotSchema>;

export const TransferStatusSchema = z.enum([
  "idle",
  "preparing",
  "extracting",
  "compressing",
  "review_required",
  "approved",
  "opening_destination",
  "waiting_for_composer",
  "inserting",
  "inserted",
  "user_submitted",
  "linked",
  "failed",
  "cancelled",
]);
export type TransferStatus = z.infer<typeof TransferStatusSchema>;

export const TransferRecordSchema = z.object({
  id: z.string(),
  projectId: z.string().optional(),
  sourceConversationId: z.string(),
  destinationConversationId: z.string().optional(),
  sourcePlatform: AIPlatformSchema,
  destinationPlatform: AIPlatformSchema,
  contextSnapshotId: z.string().optional(),
  compressionMode: CompressionModeSchema.default("smart"),
  transferStatus: TransferStatusSchema,
  tokenEstimate: z.number().int().nonnegative().default(0),
  createdAt: z.string().datetime(),
  completedAt: z.string().datetime().optional(),
  error: z.string().optional(),
});
export type TransferRecord = z.infer<typeof TransferRecordSchema>;

export const UsageLimitStateSchema = z.object({
  detected: z.boolean(),
  type: z.enum(["usage", "rate", "context", "availability", "unknown"]),
  confidence: z.number().min(0).max(1),
  message: z.string().optional(),
  resetAt: z.string().datetime().optional(),
  detectedAt: z.string().datetime(),
});
export type UsageLimitState = z.infer<typeof UsageLimitStateSchema>;

export const EmbeddingRecordSchema = z.object({
  id: z.string(),
  entityType: z.enum(["message", "memory", "snapshot", "code_artifact"]),
  entityId: z.string(),
  projectId: z.string(),
  modelId: z.string(),
  vector: z.array(z.number()),
  createdAt: z.string().datetime(),
});
export type EmbeddingRecord = z.infer<typeof EmbeddingRecordSchema>;

export const SyncOperationSchema = z.object({
  id: z.string(),
  entityType: z.string(),
  entityId: z.string(),
  operation: z.enum(["upsert", "delete"]),
  payload: z.record(z.unknown()).optional(),
  status: z.enum(["pending", "syncing", "synced", "failed", "conflict"]),
  attempts: z.number().int().nonnegative().default(0),
  lastError: z.string().optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type SyncOperation = z.infer<typeof SyncOperationSchema>;

export const DeletionTombstoneSchema = z.object({
  id: z.string(),
  entityType: z.string(),
  entityId: z.string(),
  deletedAt: z.string().datetime(),
});
export type DeletionTombstone = z.infer<typeof DeletionTombstoneSchema>;

export const AuditEventSchema = z.object({
  id: z.string(),
  eventType: z.string(),
  entityType: z.string().optional(),
  entityId: z.string().optional(),
  metadata: z.record(z.union([z.string(), z.number(), z.boolean()])).default({}),
  createdAt: z.string().datetime(),
});
export type AuditEvent = z.infer<typeof AuditEventSchema>;
