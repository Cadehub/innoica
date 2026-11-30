-- ====================================================================
-- INNOICA WhatsApp Agents v2.2 — Group Scoped Knowledge, Context Directives,
-- Pedagogical Training & Deep Research Modes
-- Migration: 20261124000021_group_knowledge_and_training.sql
-- ====================================================================

-- 1. Extend agent_knowledge_sources with scope, target groups, usage context and purpose
ALTER TABLE public.agent_knowledge_sources
    ADD COLUMN IF NOT EXISTS scope TEXT NOT NULL DEFAULT 'all' CHECK (scope IN ('all', 'direct', 'groups')),
    ADD COLUMN IF NOT EXISTS target_group_jids TEXT[] NOT NULL DEFAULT '{}'::text[],
    ADD COLUMN IF NOT EXISTS usage_context TEXT,
    ADD COLUMN IF NOT EXISTS purpose TEXT NOT NULL DEFAULT 'general' CHECK (purpose IN ('general', 'group_management', 'training', 'deep_research'));

CREATE INDEX IF NOT EXISTS idx_knowledge_sources_scope ON public.agent_knowledge_sources(agent_id, scope);
CREATE INDEX IF NOT EXISTS idx_knowledge_sources_purpose ON public.agent_knowledge_sources(purpose);

-- 2. Update worker_get_ai_context with intelligent group-partitioned knowledge extraction
CREATE OR REPLACE FUNCTION public.worker_get_ai_context(
    p_agent_id uuid,
    p_conversation_id uuid,
    p_worker_secret text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'private'
AS $function$
DECLARE
    v_agent RECORD;
    v_conv RECORD;
    v_contact RECORD;
    v_cred RECORD;
    v_plan RECORD;
    v_voice JSONB;
    v_settings RECORD;
    v_contact_memories JSONB;
    v_conv_memories JSONB;
    v_knowledge JSONB;
    v_messages JSONB;
    v_is_group BOOLEAN := FALSE;
    v_group_jid TEXT := NULL;
BEGIN
    IF NOT private.is_authorized_worker(p_worker_secret) THEN
        RAISE EXCEPTION 'Unauthorized worker access';
    END IF;

    SELECT * INTO v_agent FROM public.agents WHERE id = p_agent_id;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', FALSE, 'error', 'agent_not_found');
    END IF;

    SELECT * INTO v_conv FROM public.conversations WHERE id = p_conversation_id;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', FALSE, 'error', 'conversation_not_found');
    END IF;

    SELECT * INTO v_contact FROM public.contacts WHERE id = v_conv.contact_id;
    IF v_contact IS NOT NULL AND v_contact.phone_number LIKE '%@g.us' THEN
        v_is_group := TRUE;
        v_group_jid := v_contact.phone_number;
    END IF;

    SELECT * INTO v_plan FROM public.resolve_effective_workspace_plan(v_agent.workspace_id);
    v_voice := public.resolve_voice_entitlement(v_agent.workspace_id);
    SELECT * INTO v_settings FROM public.app_commercial_settings WHERE id = 'default';

    IF v_agent.ai_credential_id IS NOT NULL THEN
        SELECT id, provider, encrypted_api_key INTO v_cred
        FROM public.ai_credentials
        WHERE id = v_agent.ai_credential_id;
    END IF;

    SELECT COALESCE(jsonb_agg(jsonb_build_object('key', cm.key, 'value', cm.value)), '[]'::jsonb)
    INTO v_contact_memories
    FROM public.contact_memories cm
    WHERE cm.contact_id = v_conv.contact_id;

    SELECT COALESCE(jsonb_agg(jsonb_build_object('key', cvm.key, 'value', cvm.value)), '[]'::jsonb)
    INTO v_conv_memories
    FROM public.conversation_memories cvm
    WHERE cvm.conversation_id = p_conversation_id;
    
    -- Extraction intelligente et partitionnée des connaissances (Portée & Contextes explicatifs)
    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'title', COALESCE(s.title, 'Document'),
                'source_type', COALESCE(s.source_type, 'txt'),
                'source_url', s.source_url,
                'scope', COALESCE(s.scope, 'all'),
                'purpose', COALESCE(s.purpose, 'general'),
                'usage_context', s.usage_context,
                'chunk_index', kc.chunk_index,
                'content', kc.content
            )
            ORDER BY
              CASE
                WHEN v_is_group AND s.scope = 'groups' THEN 0
                WHEN s.purpose = 'training' THEN 1
                WHEN s.purpose = 'deep_research' THEN 2
                ELSE 3
              END ASC,
              s.updated_at DESC,
              kc.chunk_index ASC
        ),
        '[]'::jsonb
    )
    INTO v_knowledge
    FROM (
        SELECT kc.source_id, kc.chunk_index, kc.content
        FROM public.agent_knowledge_chunks kc
        JOIN public.agent_knowledge_sources s2 ON s2.id = kc.source_id
        WHERE kc.agent_id = p_agent_id
          AND s2.status = 'ready'
          AND (
            CASE
              WHEN v_is_group THEN
                -- Dans un groupe WhatsApp : documents globaux OU documents spécifiquement assignés à ce groupe
                (s2.scope IN ('all', 'groups') AND (s2.target_group_jids IS NULL OR cardinality(s2.target_group_jids) = 0 OR v_group_jid = ANY(s2.target_group_jids)))
              ELSE
                -- Dans une conversation privée : documents globaux OU documents de chat direct UNIQUEMENT (exclusion stricte des contenus de groupe)
                (s2.scope IN ('all', 'direct'))
            END
          )
        ORDER BY
          CASE
            WHEN v_is_group AND s2.scope = 'groups' THEN 0
            WHEN s2.purpose = 'training' THEN 1
            WHEN s2.purpose = 'deep_research' THEN 2
            ELSE 3
          END ASC,
          s2.updated_at DESC,
          kc.chunk_index ASC
        LIMIT 25
    ) kc
    JOIN public.agent_knowledge_sources s ON s.id = kc.source_id;

    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'sender_type', m.sender_type,
                'message_type', m.message_type,
                'content', m.content,
                'voice_metadata', m.voice_metadata
            )
            ORDER BY m.created_at ASC
        ),
        '[]'::jsonb
    )
    INTO v_messages
    FROM (
        SELECT sender_type, message_type, content, voice_metadata, created_at
        FROM public.messages
        WHERE conversation_id = p_conversation_id
        ORDER BY created_at DESC
        LIMIT 8
    ) m;

    RETURN jsonb_build_object(
        'ok', TRUE,
        'agent', row_to_json(v_agent),
        'conversation', row_to_json(v_conv),
        'contact', CASE WHEN v_contact IS NOT NULL THEN row_to_json(v_contact) ELSE NULL END,
        'isGroup', v_is_group,
        'groupJid', v_group_jid,
        'credential', CASE WHEN v_cred IS NOT NULL THEN row_to_json(v_cred) ELSE NULL END,
        'plan', row_to_json(v_plan),
        'voiceEntitlement', v_voice,
        'settings', row_to_json(v_settings),
        'contactMemories', v_contact_memories,
        'conversationMemories', v_conv_memories,
        'knowledgeChunks', v_knowledge,
        'recentMessages', v_messages
    );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.worker_get_ai_context(uuid, uuid, text) TO service_role;
