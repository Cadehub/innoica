-- Migration 20261130000001: Auto-récupération du mode IA (auto-recovery human_takeover)
-- Résout définitivement le blocage des réponses WhatsApp lorsque le commerçant a envoyé un message manuel

CREATE OR REPLACE FUNCTION public.worker_ingest_inbound_message(
    p_agent_id UUID,
    p_contact_phone TEXT,
    p_push_name TEXT,
    p_wa_message_id TEXT,
    p_content TEXT,
    p_worker_secret TEXT DEFAULT NULL,
    p_message_type TEXT DEFAULT 'text',
    p_image_metadata JSONB DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
    v_agent RECORD;
    v_voice JSONB;
    v_contact_id UUID;
    v_conv RECORD;
    v_existing_msg UUID;
    v_msg_id UUID;
    v_is_new_conv BOOLEAN := FALSE;
    v_today DATE := public.current_douala_date();
    v_recovered_mode TEXT := 'ai_active';
BEGIN
    IF NOT private.is_authorized_worker(p_worker_secret) THEN
        RAISE EXCEPTION 'Unauthorized worker access';
    END IF;

    SELECT id, workspace_id, status, is_memory_enabled, primary_language
    INTO v_agent
    FROM public.agents
    WHERE id = p_agent_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', FALSE, 'reason', 'agent_not_found');
    END IF;

    v_voice := public.resolve_voice_entitlement(v_agent.workspace_id);

    IF p_wa_message_id IS NOT NULL AND p_wa_message_id <> '' THEN
        SELECT id INTO v_existing_msg
        FROM public.messages
        WHERE wa_message_id = p_wa_message_id
        LIMIT 1;

        IF FOUND THEN
            RETURN jsonb_build_object('ok', FALSE, 'reason', 'duplicate_message');
        END IF;
    END IF;

    SELECT id INTO v_contact_id
    FROM public.contacts
    WHERE workspace_id = v_agent.workspace_id AND phone_number = p_contact_phone
    LIMIT 1;

    IF v_contact_id IS NULL THEN
        INSERT INTO public.contacts (workspace_id, phone_number, display_name)
        VALUES (v_agent.workspace_id, p_contact_phone, COALESCE(NULLIF(trim(p_push_name), ''), p_contact_phone))
        ON CONFLICT (workspace_id, phone_number) DO UPDATE SET
            display_name = COALESCE(NULLIF(public.contacts.display_name, ''), EXCLUDED.display_name),
            updated_at = NOW()
        RETURNING id INTO v_contact_id;
    END IF;

    SELECT id, control_mode, unread_count, created_at, last_message_at, preferred_language
    INTO v_conv
    FROM public.conversations
    WHERE agent_id = p_agent_id AND contact_id = v_contact_id
    LIMIT 1;

    IF v_conv IS NULL THEN
        v_is_new_conv := TRUE;
        INSERT INTO public.conversations (agent_id, contact_id, control_mode, last_message_at, unread_count)
        VALUES (p_agent_id, v_contact_id, 'ai_active', NOW(), 1)
        ON CONFLICT (agent_id, contact_id) DO UPDATE SET
            last_message_at = NOW(),
            unread_count = public.conversations.unread_count + 1,
            updated_at = NOW()
        RETURNING id, control_mode, unread_count, created_at, preferred_language INTO v_conv;
    ELSE
        -- Auto-guérison / Auto-recovery : si la conversation est en human_takeover
        -- Si plus de 15 minutes d'inactivité ou intention explicite (salutation, commande, lien)
        v_recovered_mode := v_conv.control_mode;
        IF v_conv.control_mode = 'human_takeover' THEN
            IF (v_conv.last_message_at IS NULL OR (NOW() - v_conv.last_message_at > INTERVAL '15 minutes'))
               OR (COALESCE(p_content, '') ~* '^(bonjour|bonsoir|salut|hello|hi|hey|coucou|yo|commander|commande|achat|acheter|prix|tarif|combien|dispo|disponible|stock|catalogue|menu|infos?|aide|svp|merci|https?:\/\/|www\.)') THEN
                v_recovered_mode := 'ai_active';
            END IF;
        END IF;

        UPDATE public.conversations
        SET
            control_mode = v_recovered_mode,
            last_message_at = NOW(),
            unread_count = COALESCE(unread_count, 0) + 1,
            updated_at = NOW()
        WHERE id = v_conv.id
        RETURNING id, control_mode, unread_count, created_at, preferred_language INTO v_conv;
    END IF;

    INSERT INTO public.messages (
        conversation_id,
        wa_message_id,
        sender_type,
        message_type,
        image_metadata,
        content,
        delivery_status
    )
    VALUES (
        v_conv.id,
        NULLIF(p_wa_message_id, ''),
        'contact',
        COALESCE(p_message_type, 'text'),
        p_image_metadata,
        p_content,
        'received'
    )
    RETURNING id INTO v_msg_id;

    RETURN jsonb_build_object(
        'ok', TRUE,
        'workspaceId', v_agent.workspace_id,
        'agentStatus', v_agent.status,
        'agentLanguage', COALESCE(v_agent.primary_language, 'fr'),
        'planSlug', COALESCE(v_voice->>'planSlug', 'free'),
        'hasVoiceUnderstanding', COALESCE((v_voice->>'hasVoiceUnderstanding')::BOOLEAN, FALSE),
        'conversationId', v_conv.id,
        'contactId', v_contact_id,
        'controlMode', v_conv.control_mode,
        'preferredLanguage', v_conv.preferred_language,
        'messageId', v_msg_id,
        'isNewConversation', v_is_new_conv
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.worker_ingest_inbound_message TO service_role;

-- Nettoyer toutes les conversations qui étaient restées bloquées en human_takeover par le passé
UPDATE public.conversations
SET control_mode = 'ai_active', updated_at = NOW()
WHERE control_mode = 'human_takeover'
  AND (last_message_at IS NULL OR NOW() - last_message_at > INTERVAL '15 minutes');
