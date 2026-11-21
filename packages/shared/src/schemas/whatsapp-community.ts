// ====================================================================
// INNOICA WhatsApp Agents v2.0 — WhatsApp Group & Channel Validation Schemas
// ====================================================================

import { z } from 'zod';

export const WhatsAppGroupConfigSchema = z.object({
  group_jid: z.string().regex(/@g\.us$/, 'Le JID doit être un identifiant de groupe (@g.us)'),
  group_name: z.string().min(1),
  is_active: z.boolean().default(false),
  monitor_mode: z
    .enum(['mentions_only', 'keywords_only', 'all_messages', 'smart_needed'])
    .default('smart_needed'),
  keywords: z.array(z.string()).default([]),
  custom_instructions: z.string().optional().nullable(),
  allow_admin_actions: z.boolean().default(false),
  allowed_participants: z.array(z.string()).default([]),
});

export const WhatsAppChannelConfigSchema = z.object({
  channel_jid: z.string().regex(/@newsletter$/, 'Le JID doit être un identifiant de chaîne (@newsletter)'),
  channel_name: z.string().min(1),
  is_active: z.boolean().default(false),
  auto_publish_enabled: z.boolean().default(false),
  require_human_approval: z.boolean().default(true),
  custom_instructions: z.string().optional().nullable(),
});
