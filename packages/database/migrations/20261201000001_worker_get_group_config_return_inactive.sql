-- ====================================================================
-- Return inactive whatsapp_group_configs rows from worker_get_group_config
-- so the worker can distinguish explicitly disabled groups (is_active = false)
-- from unconfigured groups (NULL), while enforcing strict opt-in gating
-- (`if (!config || !config.is_active) return;`).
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
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    RETURN to_jsonb(v_config);
END;
$$;

GRANT EXECUTE ON FUNCTION public.worker_get_group_config TO anon, authenticated, service_role;
