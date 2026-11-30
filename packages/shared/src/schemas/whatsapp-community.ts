// ====================================================================
// INNOICA WhatsApp Agents v2.2 — WhatsApp Group & Channel Validation Schemas
// ====================================================================

import { z } from 'zod';

export const GroupModerationRulesSchema = z.object({
  block_unauthorized_links: z.boolean().default(true),
  block_commercial_ads: z.boolean().default(true),
  block_toxicity: z.boolean().default(true),
  max_warnings: z.number().int().min(1).max(10).default(3),
  auto_kick: z.boolean().default(false),
});

export const WhatsAppGroupConfigSchema = z.object({
  group_jid: z.string().regex(/@g\.us$/, 'Le JID doit être un identifiant de groupe (@g.us)'),
  group_name: z.string().min(1),
  is_active: z.boolean().default(false),
  monitor_mode: z
    .enum(['intelligent', 'invitation', 'silent', 'mentions_only', 'keywords_only', 'all_messages', 'smart_needed'])
    .default('intelligent'),
  keywords: z.array(z.string()).default([]),
  custom_instructions: z.string().optional().nullable(),
  allow_admin_actions: z.boolean().default(false),
  allowed_participants: z.array(z.string()).default([]),
  feature_conversational_intelligence: z.boolean().default(true),
  feature_moderation: z.boolean().default(false),
  feature_anti_link: z.boolean().default(false),
  feature_image_analysis: z.boolean().default(true),
  feature_document_analysis: z.boolean().default(true),
  allowed_link_senders: z.array(z.string()).default([]),
  moderation_rules: GroupModerationRulesSchema.optional(),
});

export const WhatsAppChannelConfigSchema = z.object({
  channel_jid: z.string().regex(/@newsletter$/, 'Le JID doit être un identifiant de chaîne (@newsletter)'),
  channel_name: z.string().min(1),
  is_active: z.boolean().default(false),
  auto_publish_enabled: z.boolean().default(false),
  require_human_approval: z.boolean().default(true),
  custom_instructions: z.string().optional().nullable(),
});
