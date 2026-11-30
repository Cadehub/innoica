// ====================================================================
// INNOICA WhatsApp Agents v2.2 — Broadcast Campaigns & Templates Types
// ====================================================================

export type CampaignStatus =
  | 'draft'
  | 'scheduled'
  | 'in_progress'
  | 'paused'
  | 'completed'
  | 'cancelled'
  | 'error';

export type CampaignTargetType =
  | 'all_contacts'
  | 'tag_filter'
  | 'custom_selection'
  | 'groups';

export interface BroadcastCampaign {
  id: string;
  workspace_id: string;
  agent_id: string;
  name: string;
  message_template: string;
  media_url?: string | null;
  media_type?: 'image' | 'document' | null;
  file_name?: string | null;
  associated_link?: string | null;
  target_type: CampaignTargetType;
  target_tag_ids: string[];
  target_contact_ids?: string[];
  target_group_jids?: string[];
  delay_seconds: number;
  scheduled_at?: string | null;
  status: CampaignStatus;
  total_count: number;
  sent_count: number;
  failed_count: number;
  error_message?: string | null;
  created_at: string;
  updated_at: string;
}

export interface BroadcastCampaignItem {
  id: string;
  campaign_id: string;
  recipient_phone: string;
  recipient_jid: string;
  recipient_name?: string | null;
  rendered_message: string;
  status: 'pending' | 'sent' | 'failed' | 'opted_out';
  error_message?: string | null;
  sent_at?: string | null;
  created_at: string;
}

export interface MessageTemplate {
  id: string;
  workspace_id: string;
  title: string;
  content: string;
  variables: string[];
  created_at: string;
  updated_at: string;
}

export interface OptOutContact {
  id: string;
  workspace_id: string;
  phone_number: string;
  reason: string;
  created_at: string;
}

export interface ContactTag {
  id: string;
  workspace_id: string;
  name: string;
  color: string;
  created_at: string;
}

export interface MessageTag {
  id: string;
  workspace_id: string;
  name: string;
  color: string;
  created_at: string;
}
