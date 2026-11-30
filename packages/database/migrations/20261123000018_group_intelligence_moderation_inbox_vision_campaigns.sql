-- ====================================================================
-- INNOICA WhatsApp Agents v2.2 — Group Intelligence, Moderation,
-- Inbox Tags & Quotes, Vision & Document Logging, Broadcast Campaigns
-- Migration: 20261123000018
-- ====================================================================

-- 1. EXTEND WHATSAPP GROUP CONFIGS (Feature Toggles, Inheritance & Modes)
ALTER TABLE public.whatsapp_group_configs
    ADD COLUMN IF NOT EXISTS feature_conversational_intelligence BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS feature_moderation BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS feature_anti_link BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS feature_image_analysis BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS feature_document_analysis BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS allowed_link_senders TEXT[] NOT NULL DEFAULT '{}'::text[],
    ADD COLUMN IF NOT EXISTS moderation_rules JSONB NOT NULL DEFAULT '{
        "block_unauthorized_links": true,
        "block_commercial_ads": true,
        "block_toxicity": true,
        "max_warnings": 3,
        "auto_kick": false
    }'::jsonb;

-- Update monitor_mode comment / values support: 'intelligent', 'invitation', 'silent'
COMMENT ON COLUMN public.whatsapp_group_configs.monitor_mode IS 'Modes: intelligent (default), invitation, silent (plus legacy: smart_needed, mentions_only, keywords_only, all_messages)';

-- 2. GROUP MODERATION LOGS TABLE
CREATE TABLE IF NOT EXISTS public.group_moderation_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    agent_id UUID NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
    group_jid TEXT NOT NULL,
    participant_jid TEXT NOT NULL,
    participant_phone TEXT NOT NULL,
    violation_type TEXT NOT NULL CHECK (violation_type IN ('unauthorized_link', 'commercial_spam', 'toxicity', 'inappropriate', 'other')),
    content_snippet TEXT,
    action_taken TEXT NOT NULL CHECK (action_taken IN ('deleted', 'warned', 'kicked', 'flagged', 'blocked')),
    warning_number INT NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'applied' CHECK (status IN ('applied', 'failed', 'reported', 'dismissed')),
    details JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_group_moderation_workspace ON public.group_moderation_logs(workspace_id);
CREATE INDEX IF NOT EXISTS idx_group_moderation_group ON public.group_moderation_logs(group_jid);
CREATE INDEX IF NOT EXISTS idx_group_moderation_agent ON public.group_moderation_logs(agent_id);
CREATE INDEX IF NOT EXISTS idx_group_moderation_phone ON public.group_moderation_logs(participant_phone);

-- 3. GROUP PARTICIPANT INFRACTIONS TABLE (Progressive Sanctions)
CREATE TABLE IF NOT EXISTS public.group_participant_infractions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    group_jid TEXT NOT NULL,
    participant_phone TEXT NOT NULL,
    warning_count INT NOT NULL DEFAULT 0,
    is_banned BOOLEAN NOT NULL DEFAULT false,
    last_violation_type TEXT,
    last_infraction_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT uq_group_infractions UNIQUE (workspace_id, group_jid, participant_phone)
);

CREATE INDEX IF NOT EXISTS idx_group_infractions_workspace ON public.group_participant_infractions(workspace_id);
CREATE INDEX IF NOT EXISTS idx_group_infractions_lookup ON public.group_participant_infractions(workspace_id, group_jid, participant_phone);

-- 4. INBOX CONTACT TAGS & MAPPINGS
CREATE TABLE IF NOT EXISTS public.contact_tags (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    color TEXT NOT NULL DEFAULT '#3b82f6',
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT uq_contact_tags_workspace_name UNIQUE (workspace_id, name)
);

CREATE INDEX IF NOT EXISTS idx_contact_tags_workspace ON public.contact_tags(workspace_id);

CREATE TABLE IF NOT EXISTS public.contact_tag_mappings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    contact_id UUID NOT NULL REFERENCES public.contacts(id) ON DELETE CASCADE,
    tag_id UUID NOT NULL REFERENCES public.contact_tags(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT uq_contact_tag_mapping UNIQUE (contact_id, tag_id)
);

CREATE INDEX IF NOT EXISTS idx_contact_tag_mappings_workspace ON public.contact_tag_mappings(workspace_id);
CREATE INDEX IF NOT EXISTS idx_contact_tag_mappings_contact ON public.contact_tag_mappings(contact_id);
CREATE INDEX IF NOT EXISTS idx_contact_tag_mappings_tag ON public.contact_tag_mappings(tag_id);

-- 5. INBOX MESSAGE TAGS & MAPPINGS
CREATE TABLE IF NOT EXISTS public.message_tags (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    color TEXT NOT NULL DEFAULT '#ef4444',
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT uq_message_tags_workspace_name UNIQUE (workspace_id, name)
);

CREATE INDEX IF NOT EXISTS idx_message_tags_workspace ON public.message_tags(workspace_id);

CREATE TABLE IF NOT EXISTS public.message_tag_mappings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    message_id UUID NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
    tag_id UUID NOT NULL REFERENCES public.message_tags(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT uq_message_tag_mapping UNIQUE (message_id, tag_id)
);

CREATE INDEX IF NOT EXISTS idx_message_tag_mappings_workspace ON public.message_tag_mappings(workspace_id);
CREATE INDEX IF NOT EXISTS idx_message_tag_mappings_message ON public.message_tag_mappings(message_id);
CREATE INDEX IF NOT EXISTS idx_message_tag_mappings_tag ON public.message_tag_mappings(tag_id);

-- 6. EXTEND MESSAGES FOR QUOTES AND DOCUMENTS
ALTER TABLE public.messages
    ADD COLUMN IF NOT EXISTS quoted_message_id TEXT DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS quoted_content TEXT DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS quoted_sender TEXT DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS document_metadata JSONB DEFAULT NULL;

-- Expand message_type check constraint to include 'document'
ALTER TABLE public.messages DROP CONSTRAINT IF EXISTS messages_message_type_check;
ALTER TABLE public.messages ADD CONSTRAINT messages_message_type_check
    CHECK (message_type IN ('text', 'audio', 'image', 'document'));

-- 7. MEDIA & VISION USAGE LOGS TABLE (Cost tracking, Quotas & Deduplication)
CREATE TABLE IF NOT EXISTS public.media_usage_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    agent_id UUID NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
    media_type TEXT NOT NULL CHECK (media_type IN ('image', 'document', 'audio')),
    provider TEXT NOT NULL CHECK (provider IN ('cloudflare', 'gemini', 'openai', 'groq', 'local')),
    file_hash TEXT,
    file_name TEXT,
    file_size_bytes BIGINT DEFAULT 0,
    processing_ms INT DEFAULT 0,
    tokens_used INT DEFAULT 0,
    cost_usd NUMERIC(10, 6) DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_media_usage_workspace ON public.media_usage_logs(workspace_id);
CREATE INDEX IF NOT EXISTS idx_media_usage_agent ON public.media_usage_logs(agent_id);
CREATE INDEX IF NOT EXISTS idx_media_usage_hash ON public.media_usage_logs(file_hash) WHERE file_hash IS NOT NULL;

-- 8. MESSAGE TEMPLATES TABLE
CREATE TABLE IF NOT EXISTS public.message_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    variables TEXT[] NOT NULL DEFAULT '{}'::text[],
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_message_templates_workspace ON public.message_templates(workspace_id);

-- 9. OPT-OUT CONTACTS TABLE (Anti-Spam & Unsubscribes)
CREATE TABLE IF NOT EXISTS public.opt_out_contacts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    phone_number TEXT NOT NULL,
    reason TEXT NOT NULL DEFAULT 'opt_out_requested',
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT uq_opt_out_contact UNIQUE (workspace_id, phone_number)
);

CREATE INDEX IF NOT EXISTS idx_opt_out_workspace_phone ON public.opt_out_contacts(workspace_id, phone_number);

-- 10. BROADCAST CAMPAIGNS TABLE
CREATE TABLE IF NOT EXISTS public.broadcast_campaigns (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    agent_id UUID NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    message_template TEXT NOT NULL,
    media_url TEXT,
    media_type TEXT CHECK (media_type IN ('image', 'document') OR media_type IS NULL),
    target_type TEXT NOT NULL DEFAULT 'all_contacts' CHECK (target_type IN ('all_contacts', 'tag_filter', 'custom_selection', 'groups')),
    target_tag_ids UUID[] NOT NULL DEFAULT '{}'::uuid[],
    delay_seconds INT NOT NULL DEFAULT 10 CHECK (delay_seconds >= 2 AND delay_seconds <= 120),
    scheduled_at TIMESTAMPTZ,
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'scheduled', 'in_progress', 'paused', 'completed', 'cancelled', 'error')),
    total_count INT NOT NULL DEFAULT 0,
    sent_count INT NOT NULL DEFAULT 0,
    failed_count INT NOT NULL DEFAULT 0,
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_broadcast_campaigns_workspace ON public.broadcast_campaigns(workspace_id);
CREATE INDEX IF NOT EXISTS idx_broadcast_campaigns_agent ON public.broadcast_campaigns(agent_id);
CREATE INDEX IF NOT EXISTS idx_broadcast_campaigns_status ON public.broadcast_campaigns(status);

-- 11. BROADCAST CAMPAIGN ITEMS TABLE (Per-recipient queue)
CREATE TABLE IF NOT EXISTS public.broadcast_campaign_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    campaign_id UUID NOT NULL REFERENCES public.broadcast_campaigns(id) ON DELETE CASCADE,
    recipient_phone TEXT NOT NULL,
    recipient_jid TEXT NOT NULL,
    recipient_name TEXT,
    rendered_message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed', 'opted_out')),
    error_message TEXT,
    sent_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_campaign_items_campaign ON public.broadcast_campaign_items(campaign_id);
CREATE INDEX IF NOT EXISTS idx_campaign_items_status ON public.broadcast_campaign_items(campaign_id, status);

-- 12. ENABLE ROW LEVEL SECURITY
ALTER TABLE public.group_moderation_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_participant_infractions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_tag_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_tag_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media_usage_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.opt_out_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.broadcast_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.broadcast_campaign_items ENABLE ROW LEVEL SECURITY;

-- 13. RLS POLICIES FOR WORKSPACE USERS
DROP POLICY IF EXISTS "Members access group_moderation_logs" ON public.group_moderation_logs;
CREATE POLICY "Members access group_moderation_logs" ON public.group_moderation_logs
    FOR ALL USING (public.is_workspace_member(workspace_id))
    WITH CHECK (public.is_workspace_member(workspace_id));

DROP POLICY IF EXISTS "Members access group_participant_infractions" ON public.group_participant_infractions;
CREATE POLICY "Members access group_participant_infractions" ON public.group_participant_infractions
    FOR ALL USING (public.is_workspace_member(workspace_id))
    WITH CHECK (public.is_workspace_member(workspace_id));

DROP POLICY IF EXISTS "Members access contact_tags" ON public.contact_tags;
CREATE POLICY "Members access contact_tags" ON public.contact_tags
    FOR ALL USING (public.is_workspace_member(workspace_id))
    WITH CHECK (public.is_workspace_member(workspace_id));

DROP POLICY IF EXISTS "Members access contact_tag_mappings" ON public.contact_tag_mappings;
CREATE POLICY "Members access contact_tag_mappings" ON public.contact_tag_mappings
    FOR ALL USING (public.is_workspace_member(workspace_id))
    WITH CHECK (public.is_workspace_member(workspace_id));

DROP POLICY IF EXISTS "Members access message_tags" ON public.message_tags;
CREATE POLICY "Members access message_tags" ON public.message_tags
    FOR ALL USING (public.is_workspace_member(workspace_id))
    WITH CHECK (public.is_workspace_member(workspace_id));

DROP POLICY IF EXISTS "Members access message_tag_mappings" ON public.message_tag_mappings;
CREATE POLICY "Members access message_tag_mappings" ON public.message_tag_mappings
    FOR ALL USING (public.is_workspace_member(workspace_id))
    WITH CHECK (public.is_workspace_member(workspace_id));

DROP POLICY IF EXISTS "Members access media_usage_logs" ON public.media_usage_logs;
CREATE POLICY "Members access media_usage_logs" ON public.media_usage_logs
    FOR ALL USING (public.is_workspace_member(workspace_id))
    WITH CHECK (public.is_workspace_member(workspace_id));

DROP POLICY IF EXISTS "Members access message_templates" ON public.message_templates;
CREATE POLICY "Members access message_templates" ON public.message_templates
    FOR ALL USING (public.is_workspace_member(workspace_id))
    WITH CHECK (public.is_workspace_member(workspace_id));

DROP POLICY IF EXISTS "Members access opt_out_contacts" ON public.opt_out_contacts;
CREATE POLICY "Members access opt_out_contacts" ON public.opt_out_contacts
    FOR ALL USING (public.is_workspace_member(workspace_id))
    WITH CHECK (public.is_workspace_member(workspace_id));

DROP POLICY IF EXISTS "Members access broadcast_campaigns" ON public.broadcast_campaigns;
CREATE POLICY "Members access broadcast_campaigns" ON public.broadcast_campaigns
    FOR ALL USING (public.is_workspace_member(workspace_id))
    WITH CHECK (public.is_workspace_member(workspace_id));

DROP POLICY IF EXISTS "Members access broadcast_campaign_items" ON public.broadcast_campaign_items;
CREATE POLICY "Members access broadcast_campaign_items" ON public.broadcast_campaign_items
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM public.broadcast_campaigns c
            WHERE c.id = broadcast_campaign_items.campaign_id
              AND public.is_workspace_member(c.workspace_id)
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.broadcast_campaigns c
            WHERE c.id = broadcast_campaign_items.campaign_id
              AND public.is_workspace_member(c.workspace_id)
        )
    );

-- 14. WORKER RPCs (SECURITY DEFINER)

-- 14.1 Updated worker_get_group_config
CREATE OR REPLACE FUNCTION public.worker_get_group_config(
    p_agent_id UUID,
    p_group_jid TEXT,
    p_worker_secret TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
    v_config RECORD;
BEGIN
    IF NOT private.is_authorized_worker(p_worker_secret) THEN
        RAISE EXCEPTION 'Unauthorized worker access';
    END IF;

    SELECT * INTO v_config
    FROM public.whatsapp_group_configs
    WHERE agent_id = p_agent_id
      AND group_jid = p_group_jid
      AND is_active = TRUE
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    RETURN to_jsonb(v_config);
END;
$$;

GRANT EXECUTE ON FUNCTION public.worker_get_group_config TO anon, authenticated, service_role;

-- 14.2 worker_log_moderation_action
CREATE OR REPLACE FUNCTION public.worker_log_moderation_action(
    p_agent_id UUID,
    p_group_jid TEXT,
    p_participant_jid TEXT,
    p_participant_phone TEXT,
    p_violation_type TEXT,
    p_content_snippet TEXT,
    p_action_taken TEXT,
    p_warning_number INT DEFAULT 1,
    p_details JSONB DEFAULT '{}'::jsonb,
    p_worker_secret TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
    v_workspace_id UUID;
    v_log_id UUID;
BEGIN
    IF NOT private.is_authorized_worker(p_worker_secret) THEN
        RAISE EXCEPTION 'Unauthorized worker access';
    END IF;

    SELECT workspace_id INTO v_workspace_id
    FROM public.agents
    WHERE id = p_agent_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'error', 'Agent not found');
    END IF;

    INSERT INTO public.group_moderation_logs (
        workspace_id,
        agent_id,
        group_jid,
        participant_jid,
        participant_phone,
        violation_type,
        content_snippet,
        action_taken,
        warning_number,
        details
    ) VALUES (
        v_workspace_id,
        p_agent_id,
        p_group_jid,
        p_participant_jid,
        p_participant_phone,
        p_violation_type,
        p_content_snippet,
        p_action_taken,
        p_warning_number,
        p_details
    ) RETURNING id INTO v_log_id;

    RETURN jsonb_build_object('ok', true, 'log_id', v_log_id);
END;
$$;

GRANT EXECUTE ON FUNCTION public.worker_log_moderation_action TO anon, authenticated, service_role;

-- 14.3 worker_record_group_infraction
CREATE OR REPLACE FUNCTION public.worker_record_group_infraction(
    p_agent_id UUID,
    p_group_jid TEXT,
    p_participant_phone TEXT,
    p_violation_type TEXT,
    p_worker_secret TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
    v_workspace_id UUID;
    v_new_warning_count INT;
    v_is_banned BOOLEAN;
BEGIN
    IF NOT private.is_authorized_worker(p_worker_secret) THEN
        RAISE EXCEPTION 'Unauthorized worker access';
    END IF;

    SELECT workspace_id INTO v_workspace_id
    FROM public.agents
    WHERE id = p_agent_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'error', 'Agent not found');
    END IF;

    INSERT INTO public.group_participant_infractions (
        workspace_id,
        group_jid,
        participant_phone,
        warning_count,
        last_violation_type,
        last_infraction_at
    ) VALUES (
        v_workspace_id,
        p_group_jid,
        p_participant_phone,
        1,
        p_violation_type,
        timezone('utc'::text, now())
    )
    ON CONFLICT (workspace_id, group_jid, participant_phone)
    DO UPDATE SET
        warning_count = public.group_participant_infractions.warning_count + 1,
        last_violation_type = p_violation_type,
        last_infraction_at = timezone('utc'::text, now())
    RETURNING warning_count, is_banned INTO v_new_warning_count, v_is_banned;

    RETURN jsonb_build_object(
        'ok', true,
        'warning_count', v_new_warning_count,
        'is_banned', v_is_banned
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.worker_record_group_infraction TO anon, authenticated, service_role;

-- 14.4 worker_log_media_usage
CREATE OR REPLACE FUNCTION public.worker_log_media_usage(
    p_agent_id UUID,
    p_media_type TEXT,
    p_provider TEXT,
    p_file_hash TEXT DEFAULT NULL,
    p_file_name TEXT DEFAULT NULL,
    p_file_size_bytes BIGINT DEFAULT 0,
    p_processing_ms INT DEFAULT 0,
    p_tokens_used INT DEFAULT 0,
    p_cost_usd NUMERIC DEFAULT 0,
    p_worker_secret TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
    v_workspace_id UUID;
    v_id UUID;
BEGIN
    IF NOT private.is_authorized_worker(p_worker_secret) THEN
        RAISE EXCEPTION 'Unauthorized worker access';
    END IF;

    SELECT workspace_id INTO v_workspace_id
    FROM public.agents
    WHERE id = p_agent_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'error', 'Agent not found');
    END IF;

    INSERT INTO public.media_usage_logs (
        workspace_id,
        agent_id,
        media_type,
        provider,
        file_hash,
        file_name,
        file_size_bytes,
        processing_ms,
        tokens_used,
        cost_usd
    ) VALUES (
        v_workspace_id,
        p_agent_id,
        p_media_type,
        p_provider,
        p_file_hash,
        p_file_name,
        p_file_size_bytes,
        p_processing_ms,
        p_tokens_used,
        p_cost_usd
    ) RETURNING id INTO v_id;

    RETURN jsonb_build_object('ok', true, 'log_id', v_id);
END;
$$;

GRANT EXECUTE ON FUNCTION public.worker_log_media_usage TO anon, authenticated, service_role;

-- 14.5 worker_check_opt_out
CREATE OR REPLACE FUNCTION public.worker_check_opt_out(
    p_agent_id UUID,
    p_phone_number TEXT,
    p_worker_secret TEXT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
    v_workspace_id UUID;
    v_is_opted_out BOOLEAN := false;
BEGIN
    IF NOT private.is_authorized_worker(p_worker_secret) THEN
        RAISE EXCEPTION 'Unauthorized worker access';
    END IF;

    SELECT workspace_id INTO v_workspace_id
    FROM public.agents
    WHERE id = p_agent_id;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    SELECT EXISTS (
        SELECT 1 FROM public.opt_out_contacts
        WHERE workspace_id = v_workspace_id
          AND phone_number = p_phone_number
    ) INTO v_is_opted_out;

    RETURN v_is_opted_out;
END;
$$;

GRANT EXECUTE ON FUNCTION public.worker_check_opt_out TO anon, authenticated, service_role;

-- 14.6 worker_register_opt_out
CREATE OR REPLACE FUNCTION public.worker_register_opt_out(
    p_agent_id UUID,
    p_phone_number TEXT,
    p_reason TEXT DEFAULT 'opt_out_requested',
    p_worker_secret TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
    v_workspace_id UUID;
BEGIN
    IF NOT private.is_authorized_worker(p_worker_secret) THEN
        RAISE EXCEPTION 'Unauthorized worker access';
    END IF;

    SELECT workspace_id INTO v_workspace_id
    FROM public.agents
    WHERE id = p_agent_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'error', 'Agent not found');
    END IF;

    INSERT INTO public.opt_out_contacts (
        workspace_id,
        phone_number,
        reason
    ) VALUES (
        v_workspace_id,
        p_phone_number,
        p_reason
    )
    ON CONFLICT (workspace_id, phone_number) DO NOTHING;

    RETURN jsonb_build_object('ok', true, 'phone_number', p_phone_number);
END;
$$;

GRANT EXECUTE ON FUNCTION public.worker_register_opt_out TO anon, authenticated, service_role;

-- 15. PERMISSIONS FOR AUTHENTICATED USERS
GRANT ALL ON TABLE public.group_moderation_logs TO authenticated, service_role;
GRANT ALL ON TABLE public.group_participant_infractions TO authenticated, service_role;
GRANT ALL ON TABLE public.contact_tags TO authenticated, service_role;
GRANT ALL ON TABLE public.contact_tag_mappings TO authenticated, service_role;
GRANT ALL ON TABLE public.message_tags TO authenticated, service_role;
GRANT ALL ON TABLE public.message_tag_mappings TO authenticated, service_role;
GRANT ALL ON TABLE public.media_usage_logs TO authenticated, service_role;
GRANT ALL ON TABLE public.message_templates TO authenticated, service_role;
GRANT ALL ON TABLE public.opt_out_contacts TO authenticated, service_role;
GRANT ALL ON TABLE public.broadcast_campaigns TO authenticated, service_role;
GRANT ALL ON TABLE public.broadcast_campaign_items TO authenticated, service_role;
