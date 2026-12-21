import { z } from "zod";
import { AIPlatformSchema } from "./platforms";
import { CompressionModeSchema } from "./entities";

export const ThemePreferenceSchema = z.enum(["system", "light", "dark"]);
export type ThemePreference = z.infer<typeof ThemePreferenceSchema>;

export const ProcessingModeSchema = z.enum(["basic", "local_ai", "external_ai"]);
export type ProcessingMode = z.infer<typeof ProcessingModeSchema>;

export const UserPreferencesSchema = z.object({
  // General
  theme: ThemePreferenceSchema.default("system"),
  language: z.string().default("en"),
  defaultProjectId: z.string().default("proj_inbox"),
  defaultDestination: AIPlatformSchema.default("claude"),
  defaultCompressionMode: CompressionModeSchema.default("smart"),
  defaultTokenBudget: z.number().int().min(500).max(128000).default(8000),

  // Capture
  autoCaptureEnabled: z.boolean().default(true),
  enabledPlatforms: z
    .array(AIPlatformSchema)
    .default(["chatgpt", "claude", "gemini", "deepseek"]),
  captureExistingMessages: z.boolean().default(true),
  captureCodeBlocks: z.boolean().default(true),
  captureAttachmentMetadata: z.boolean().default(true),
  usageLimitNotifications: z.boolean().default(true),
  excludedConversationIds: z.array(z.string()).default([]),

  // AI Processing
  processingMode: ProcessingModeSchema.default("basic"),
  localModelId: z.string().optional(),
  externalProviderEndpoint: z.string().optional(),
  externalProviderModel: z.string().optional(),

  // Memory
  autoMemorySuggestions: z.boolean().default(true),
  globalMemoryEnabled: z.boolean().default(false),
  requireMemoryApproval: z.boolean().default(true),
  retentionDays: z.number().int().min(0).default(0), // 0 = keep forever

  // Privacy & Security
  secretDetectionEnabled: z.boolean().default(true),
  redactSecretsByDefault: z.boolean().default(true),
  cloudSyncEnabled: z.boolean().default(false),
  e2eeEnabled: z.boolean().default(false),
  localAnalyticsEnabled: z.boolean().default(true),

  // Advanced
  debugLoggingEnabled: z.boolean().default(false),
  experimentalFeaturesEnabled: z.boolean().default(false),

  updatedAt: z.string().datetime(),
});
export type UserPreferences = z.infer<typeof UserPreferencesSchema>;

export function createDefaultPreferences(now = new Date().toISOString()): UserPreferences {
  return UserPreferencesSchema.parse({ updatedAt: now });
}

export const PreferenceRecordSchema = z.object({
  key: z.string(),
  value: z.unknown(),
  updatedAt: z.string().datetime(),
});
export type PreferenceRecord = z.infer<typeof PreferenceRecordSchema>;
