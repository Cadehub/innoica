// ====================================================================
// INNOICA WhatsApp Agents v2.0 — WhatsApp Group & Channel Types
// ====================================================================

export interface WhatsAppGroupConfig {
  id: string;
  workspace_id: string;
  agent_id: string;
  group_jid: string;
  group_name: string;
  is_active: boolean;
  monitor_mode: 'mentions_only' | 'keywords_only' | 'all_messages' | 'smart_needed';
  keywords: string[];
  custom_instructions: string | null;
  allow_admin_actions: boolean;
  allowed_participants: string[];
  created_at: string;
  updated_at: string;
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
