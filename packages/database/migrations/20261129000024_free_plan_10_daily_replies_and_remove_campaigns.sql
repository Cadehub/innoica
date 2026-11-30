-- ====================================================================
-- INNOICA v2.3 Migration: Free Plan 10 Bot Replies Per Day & Campaigns Cleanup
-- ====================================================================

-- 1. Mise à jour stricte du plan Free en base de données :
-- Quota journalier : 10 réponses du bot par jour au total (pas 5 conversations et 10 réponses)
UPDATE public.plans
SET
    max_daily_new_conversations = NULL,
    max_daily_bot_replies_per_conv = 10,
    features = '[
      "1 Agent IA WhatsApp",
      "1 Numéro WhatsApp connecté",
      "10 réponses du bot IA / jour",
      "Vitrine Web & Boutique IA (jusqu''à 5 produits)",
      "Bouton de commande directe WhatsApp",
      "BYOK (OpenRouter, Groq, Gemini, OpenAI)",
      "Base de connaissances (FAQ & TXT)",
      "Historique conservé 7 jours",
      "Messages texte uniquement",
      "Signature INNOICA sur les réponses IA"
    ]'::jsonb
WHERE slug = 'free';

-- 2. Mise à jour de la fonction reserve_ai_reply_quota pour appliquer strictement
-- la limite de 10 réponses du bot par jour pour tout le workspace sur le plan Free
CREATE OR REPLACE FUNCTION public.reserve_ai_reply_quota(
    p_workspace_id UUID,
    p_agent_id UUID,
    p_conversation_id UUID,
    p_contact_phone TEXT,
    p_idempotency_key TEXT,
    p_worker_secret TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
    v_today DATE := public.current_douala_date();
    v_plan RECORD;
    v_existing RECORD;
    v_claim_exists BOOLEAN := FALSE;
    v_daily_new_convs INTEGER := 0;
    v_conv_replies INTEGER := 0;
    v_workspace_replies INTEGER := 0;
    v_clean_phone TEXT := regexp_replace(coalesce(p_contact_phone, ''), '[^0-9+@lid.]', '', 'g');
BEGIN
    IF NOT private.is_authorized_worker(p_worker_secret) THEN
        RAISE EXCEPTION 'Unauthorized worker access';
    END IF;

    -- Verrou transactionnel par workspace + jour Africa/Douala
    PERFORM pg_advisory_xact_lock(hashtext('quota:' || p_workspace_id::TEXT || ':' || v_today::TEXT));

    SELECT * INTO v_plan FROM public.resolve_effective_workspace_plan(p_workspace_id);
    IF NOT FOUND THEN
        RETURN jsonb_build_object('allowed', FALSE, 'reason', 'workspace_not_found');
    END IF;

    IF v_plan.workspace_status = 'suspended' THEN
        RETURN jsonb_build_object('allowed', FALSE, 'reason', 'workspace_suspended', 'planSlug', v_plan.plan_slug);
    END IF;

    -- Idempotence : si la clé existe déjà en reserved ou confirmed
    SELECT * INTO v_existing
    FROM public.quota_reply_reservations
    WHERE idempotency_key = p_idempotency_key;

    IF FOUND AND v_existing.status IN ('reserved', 'confirmed') THEN
        SELECT COUNT(*) INTO v_workspace_replies
        FROM public.quota_reply_reservations
        WHERE workspace_id = p_workspace_id AND period_date = v_today AND status IN ('reserved', 'confirmed');

        RETURN jsonb_build_object(
            'allowed', TRUE,
            'idempotent', TRUE,
            'reservationId', v_existing.id,
            'planSlug', v_plan.plan_slug,
            'hasWatermark', v_plan.has_watermark,
            'periodDate', v_today::TEXT,
            'usedWorkspaceReplies', v_workspace_replies,
            'maxWorkspaceReplies', 10
        );
    END IF;

    -- REGLE STRICTE PLAN FREE : 10 réponses du bot IA par jour au total pour le workspace
    IF v_plan.plan_slug = 'free' THEN
        SELECT COUNT(*) INTO v_workspace_replies
        FROM public.quota_reply_reservations
        WHERE workspace_id = p_workspace_id
          AND period_date = v_today
          AND status IN ('reserved', 'confirmed');

        IF v_workspace_replies >= 10 THEN
            RETURN jsonb_build_object(
                'allowed', FALSE,
                'reason', 'daily_workspace_replies_quota_reached',
                'planSlug', 'free',
                'hasWatermark', TRUE,
                'periodDate', v_today::TEXT,
                'usedWorkspaceReplies', v_workspace_replies,
                'maxWorkspaceReplies', 10
            );
        END IF;
    ELSE
        -- Pour les autres plans éventuels avec limitation par conversation
        IF v_plan.max_daily_bot_replies_per_conv IS NOT NULL THEN
            SELECT COUNT(*) INTO v_conv_replies
            FROM public.quota_reply_reservations
            WHERE conversation_id = p_conversation_id
              AND period_date = v_today
              AND status IN ('reserved', 'confirmed');

            IF v_conv_replies >= v_plan.max_daily_bot_replies_per_conv THEN
                RETURN jsonb_build_object(
                    'allowed', FALSE,
                    'reason', 'daily_conversation_replies_quota_reached',
                    'planSlug', v_plan.plan_slug,
                    'hasWatermark', v_plan.has_watermark,
                    'periodDate', v_today::TEXT,
                    'usedConvReplies', v_conv_replies,
                    'maxConvReplies', v_plan.max_daily_bot_replies_per_conv
                );
            END IF;
        END IF;
    END IF;

    -- Réserver le créneau de réponse
    INSERT INTO public.quota_reply_reservations (
        workspace_id, agent_id, conversation_id, contact_phone, period_date, idempotency_key, status
    )
    VALUES (
        p_workspace_id, p_agent_id, p_conversation_id, v_clean_phone, v_today, p_idempotency_key, 'reserved'
    )
    ON CONFLICT (idempotency_key) DO UPDATE SET
        status = CASE
            WHEN public.quota_reply_reservations.status = 'released' THEN 'reserved'
            ELSE public.quota_reply_reservations.status
        END
    RETURNING id INTO v_existing.id;

    RETURN jsonb_build_object(
        'allowed', TRUE,
        'reservationId', v_existing.id,
        'planSlug', v_plan.plan_slug,
        'hasWatermark', v_plan.has_watermark,
        'periodDate', v_today::TEXT,
        'usedWorkspaceReplies', v_workspace_replies + 1,
        'maxWorkspaceReplies', 10
    );
END;
$$;
