// ====================================================================
// INNOICA WhatsApp Agents v2.2 — WhatsApp Group & Community Types
// ====================================================================

export type GroupMonitorMode =
  | 'intelligent'
  | 'invitation'
  | 'silent'
  | 'smart_needed'
  | 'mentions_only'
  | 'keywords_only'
  | 'all_messages';

export interface GroupModerationRules {
  block_unauthorized_links?: boolean;
  block_commercial_ads?: boolean;
  block_toxicity?: boolean;
  max_warnings?: number;
  auto_kick?: boolean;
}

export interface WhatsAppGroupConfig {
  id: string;
  workspace_id: string;
  agent_id: string;
  group_jid: string;
  group_name: string;
  is_active: boolean;
  monitor_mode: GroupMonitorMode;
  keywords: string[];
  custom_instructions: string | null;
  allow_admin_actions: boolean;
  allowed_participants: string[];
  feature_conversational_intelligence?: boolean;
  feature_moderation?: boolean;
  feature_anti_link?: boolean;
  feature_image_analysis?: boolean;
  feature_document_analysis?: boolean;
  allowed_link_senders?: string[];
  moderation_rules?: GroupModerationRules;
  created_at: string;
  updated_at: string;
}

export interface GroupModerationLog {
  id: string;
  workspace_id: string;
  agent_id: string;
  group_jid: string;
  participant_jid: string;
  participant_phone: string;
  violation_type: 'unauthorized_link' | 'commercial_spam' | 'toxicity' | 'inappropriate' | 'other';
  content_snippet?: string | null;
  action_taken: 'deleted' | 'warned' | 'kicked' | 'flagged' | 'blocked';
  warning_number: number;
  status: 'applied' | 'failed' | 'reported' | 'dismissed';
  details?: Record<string, unknown>;
  created_at: string;
}

export interface GroupParticipantInfraction {
  id: string;
  workspace_id: string;
  group_jid: string;
  participant_phone: string;
  warning_count: number;
  is_banned: boolean;
  last_violation_type?: string | null;
  last_infraction_at: string;
  created_at: string;
}

export interface WhatsAppChannelConfig {
  id: string;
  workspace_id: string;
  agent_id: string;
  channel_jid: string;
  channel_name: string;
  is_active: boolean;
  auto_publish_enabled: boolean;
  require_human_approval: boolean;
  custom_instructions: string | null;
  created_at: string;
  updated_at: string;
}
