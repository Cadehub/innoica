-- ====================================================================
-- INNOICA WhatsApp Agents v2.1 — Worker RPC Get Group Config
-- Allows background workers with WORKER_INTERNAL_SECRET to read
-- whatsapp_group_configs without requiring SUPABASE_SERVICE_ROLE_KEY
-- ====================================================================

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
