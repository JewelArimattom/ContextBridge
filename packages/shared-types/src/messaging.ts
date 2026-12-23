import { z } from "zod";
import { AIPlatformSchema } from "./platforms";
import {
  CaptureCompletenessSchema,
  CaptureStatusSchema,
  CompressionModeSchema,
  NormalizedMessageSchema,
  UsageLimitStateSchema,
} from "./entities";

/**
 * Validated runtime messages between popup, sidepanel, options, content, and background.
 */
export const ExtensionMessageSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("PING"),
  }),
  z.object({
    type: z.literal("GET_ACTIVE_TAB_CONTEXT"),
  }),
  z.object({
    type: z.literal("CAPTURE_CONTROL"),
    action: z.enum(["start", "pause", "resume", "stop", "exclude"]),
    conversationId: z.string().optional(),
  }),
  z.object({
    type: z.literal("CAPTURE_BATCH"),
    platform: AIPlatformSchema,
    externalConversationId: z.string().nullable(),
    title: z.string().nullable(),
    url: z.string(),
    messages: z.array(NormalizedMessageSchema),
    captureStatus: CaptureStatusSchema,
    captureCompleteness: CaptureCompletenessSchema,
  }),
  z.object({
    type: z.literal("USAGE_LIMIT_DETECTED"),
    platform: AIPlatformSchema,
    state: UsageLimitStateSchema,
  }),
  z.object({
    type: z.literal("INSERT_CONTEXT"),
    prompt: z.string(),
    timeoutMs: z.number().int().positive().max(30000).optional(),
  }),
  z.object({
    type: z.literal("START_TRANSFER"),
    sourceConversationId: z.string(),
    sourcePlatform: AIPlatformSchema,
    destinationPlatform: AIPlatformSchema,
    projectId: z.string().optional(),
    compressionMode: CompressionModeSchema,
    tokenEstimate: z.number().int().nonnegative(),
    prompt: z.string(),
  }),
  z.object({
    type: z.literal("OPEN_SIDEPANEL"),
  }),
  z.object({
    type: z.literal("OPEN_OPTIONS"),
    section: z.string().optional(),
  }),
  z.object({
    type: z.literal("PREFERENCES_UPDATED"),
    updatedAt: z.string().datetime(),
  }),
]);
export type ExtensionMessage = z.infer<typeof ExtensionMessageSchema>;

export const ActiveTabContextSchema = z.object({
  tabId: z.number().int().optional(),
  url: z.string().default(""),
  title: z.string().default(""),
  platform: AIPlatformSchema.nullable(),
  platformDisplayName: z.string().nullable(),
  isSupportedHost: z.boolean(),
  captureStatus: CaptureStatusSchema,
  captureCounts: z.object({ detected: z.number(), confirmed: z.number() }).optional(),
  conversationId: z.string().optional(),
  conversationTitle: z.string().optional(),
  messageCount: z.number().int().nonnegative().default(0),
  tokenEstimate: z.number().int().nonnegative().default(0),
});
export type ActiveTabContext = z.infer<typeof ActiveTabContextSchema>;
