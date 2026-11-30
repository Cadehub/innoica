-- ====================================================================
-- INNOICA WhatsApp Agents v2.2 — Universal Natural-Language Automation Engine
-- Migration 000015: 7 Multi-Tenant Tables, RLS, Triggers, Realtime & Worker RPCs
-- ====================================================================

-- ====================================================================
-- SECTION A: TABLES, CONSTRAINTS, INDEXES, TRIGGERS & RLS
-- ====================================================================

-- 1. automation_processes
CREATE TABLE IF NOT EXISTS public.automation_processes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    agent_id UUID REFERENCES public.agents(id) ON DELETE SET NULL,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    summary TEXT,
    natural_language_prompt TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'ready', 'paused', 'archived')),
    trigger_type TEXT NOT NULL DEFAULT 'inbound_message' CHECK (trigger_type IN ('inbound_message', 'cron', 'interval', 'manual')),
    cron_expression TEXT,
    interval_seconds INTEGER CHECK (interval_seconds IS NULL OR interval_seconds >= 10),
    next_run_at TIMESTAMPTZ,
    last_run_at TIMESTAMPTZ,
    spec JSONB NOT NULL DEFAULT '{}'::jsonb,
    version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_automation_processes_ws_status
    ON public.automation_processes(workspace_id, status);

CREATE INDEX IF NOT EXISTS idx_automation_processes_due_schedule
    ON public.automation_processes(next_run_at)
    WHERE status = 'ready' AND trigger_type IN ('cron', 'interval') AND next_run_at IS NOT NULL;

DROP TRIGGER IF EXISTS trg_automation_processes_updated_at ON public.automation_processes;
CREATE TRIGGER trg_automation_processes_updated_at
    BEFORE UPDATE ON public.automation_processes
    FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.automation_processes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "automation_processes_workspace_isolation" ON public.automation_processes;
CREATE POLICY "automation_processes_workspace_isolation"
    ON public.automation_processes
    FOR ALL
    USING (public.is_workspace_member(workspace_id))
    WITH CHECK (
        public.is_workspace_member(workspace_id)
        AND (
            agent_id IS NULL
            OR EXISTS (
                SELECT 1 FROM public.agents a
                WHERE a.id = agent_id AND a.workspace_id = automation_processes.workspace_id
            )
        )
    );


-- 2. automation_executions (11-state lifecycle)
CREATE TABLE IF NOT EXISTS public.automation_executions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    process_id UUID NOT NULL REFERENCES public.automation_processes(id) ON DELETE CASCADE,
    agent_id UUID REFERENCES public.agents(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'ready' CHECK (
        status IN (
            'draft',
            'ready',
            'running',
            'waiting_event',
            'waiting_human',
            'paused',
            'retrying',
            'completed',
            'failed',
            'cancelled',
            'expired'
        )
    ),
    context_state JSONB NOT NULL DEFAULT '{}'::jsonb,
    active_actor_role TEXT CHECK (
        active_actor_role IS NULL
        OR active_actor_role IN ('client', 'fournisseur', 'responsable', 'collaborateur', 'transporteur', 'system')
    ),
    trigger_type TEXT NOT NULL DEFAULT 'manual' CHECK (trigger_type IN ('inbound_message', 'cron', 'interval', 'manual')),
    trigger_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    current_step_summary TEXT,
    step_count INTEGER NOT NULL DEFAULT 0 CHECK (step_count >= 0),
    max_steps INTEGER NOT NULL DEFAULT 50 CHECK (max_steps >= 1),
    retry_count INTEGER NOT NULL DEFAULT 0 CHECK (retry_count >= 0),
    max_retries INTEGER NOT NULL DEFAULT 3 CHECK (max_retries >= 0),
    next_run_at TIMESTAMPTZ,
    next_retry_at TIMESTAMPTZ,
    lock_token TEXT,
    locked_until TIMESTAMPTZ,
    error_message TEXT,
    correlation_key TEXT,
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_automation_executions_ws_status
    ON public.automation_executions(workspace_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_automation_executions_process
    ON public.automation_executions(process_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_automation_executions_due_retry
    ON public.automation_executions(next_retry_at, next_run_at)
    WHERE status = 'retrying';

CREATE INDEX IF NOT EXISTS idx_automation_executions_stale_lock
    ON public.automation_executions(locked_until)
    WHERE status = 'running' AND locked_until IS NOT NULL;

DROP TRIGGER IF EXISTS trg_automation_executions_updated_at ON public.automation_executions;
CREATE TRIGGER trg_automation_executions_updated_at
    BEFORE UPDATE ON public.automation_executions
    FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.automation_executions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "automation_executions_workspace_isolation" ON public.automation_executions;
CREATE POLICY "automation_executions_workspace_isolation"
    ON public.automation_executions
    FOR ALL
    USING (public.is_workspace_member(workspace_id))
    WITH CHECK (
        public.is_workspace_member(workspace_id)
        AND EXISTS (
            SELECT 1 FROM public.automation_processes p
            WHERE p.id = process_id AND p.workspace_id = automation_executions.workspace_id
        )
        AND (
            agent_id IS NULL
            OR EXISTS (
                SELECT 1 FROM public.agents a
                WHERE a.id = agent_id AND a.workspace_id = automation_executions.workspace_id
            )
        )
    );


-- 3. pending_wait_contexts (multi-interlocutor concurrent waits)
CREATE TABLE IF NOT EXISTS public.pending_wait_contexts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    execution_id UUID NOT NULL REFERENCES public.automation_executions(id) ON DELETE CASCADE,
    expected_contact_id UUID REFERENCES public.contacts(id) ON DELETE SET NULL,
    expected_contact_phone TEXT,
    expected_reply_jid TEXT,
    expected_contact_role TEXT NOT NULL CHECK (
        expected_contact_role IN ('client', 'fournisseur', 'responsable', 'collaborateur', 'transporteur')
    ),
    outbound_message_id TEXT,
    correlation_id TEXT NOT NULL,
    expected_response_type TEXT NOT NULL DEFAULT 'text',
    expected_criteria JSONB NOT NULL DEFAULT '{}'::jsonb,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'matched', 'expired', 'cancelled')),
    reminder_count INTEGER NOT NULL DEFAULT 0 CHECK (reminder_count >= 0),
    next_reminder_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ NOT NULL,
    matched_message_id UUID REFERENCES public.messages(id) ON DELETE SET NULL,
    matched_payload JSONB,
    matched_at TIMESTAMPTZ,
    resolution_note TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pending_waits_ws_status
    ON public.pending_wait_contexts(workspace_id, status);

CREATE INDEX IF NOT EXISTS idx_pending_waits_exec_status
    ON public.pending_wait_contexts(execution_id, status);

CREATE INDEX IF NOT EXISTS idx_pending_waits_contact_lookup
    ON public.pending_wait_contexts(workspace_id, expected_contact_id, expected_contact_phone)
    WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_pending_waits_outbound_msg
    ON public.pending_wait_contexts(workspace_id, outbound_message_id)
    WHERE outbound_message_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_pending_waits_due_reminder
    ON public.pending_wait_contexts(next_reminder_at)
    WHERE status = 'active' AND next_reminder_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_pending_waits_due_expiry
    ON public.pending_wait_contexts(expires_at)
    WHERE status = 'active';

DROP TRIGGER IF EXISTS trg_pending_wait_contexts_updated_at ON public.pending_wait_contexts;
CREATE TRIGGER trg_pending_wait_contexts_updated_at
    BEFORE UPDATE ON public.pending_wait_contexts
    FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.pending_wait_contexts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "pending_wait_contexts_workspace_isolation" ON public.pending_wait_contexts;
CREATE POLICY "pending_wait_contexts_workspace_isolation"
    ON public.pending_wait_contexts
    FOR ALL
    USING (public.is_workspace_member(workspace_id))
    WITH CHECK (
        public.is_workspace_member(workspace_id)
        AND EXISTS (
            SELECT 1 FROM public.automation_executions e
            WHERE e.id = execution_id AND e.workspace_id = pending_wait_contexts.workspace_id
        )
        AND (
            expected_contact_id IS NULL
            OR EXISTS (
                SELECT 1 FROM public.contacts c
                WHERE c.id = expected_contact_id AND c.workspace_id = pending_wait_contexts.workspace_id
            )
        )
        AND (
            matched_message_id IS NULL
            OR EXISTS (
                SELECT 1
                FROM public.messages m
                INNER JOIN public.conversations conv ON conv.id = m.conversation_id
                INNER JOIN public.agents a ON a.id = conv.agent_id
                WHERE m.id = matched_message_id AND a.workspace_id = pending_wait_contexts.workspace_id
            )
        )
    );


-- 4. automation_approvals (human-in-the-loop sensitive action approvals)
CREATE TABLE IF NOT EXISTS public.automation_approvals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    execution_id UUID NOT NULL REFERENCES public.automation_executions(id) ON DELETE CASCADE,
    action_type TEXT NOT NULL,
    tool_name TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    summary TEXT NOT NULL,
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    idempotency_key TEXT,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'expired')),
    requested_by_execution UUID REFERENCES public.automation_executions(id) ON DELETE CASCADE,
    requested_by_role TEXT,
    decided_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    decision_comment TEXT,
    decided_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_automation_approvals_ws_status
    ON public.automation_approvals(workspace_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_automation_approvals_exec
    ON public.automation_approvals(execution_id);

DROP TRIGGER IF EXISTS trg_automation_approvals_updated_at ON public.automation_approvals;
CREATE TRIGGER trg_automation_approvals_updated_at
    BEFORE UPDATE ON public.automation_approvals
    FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.automation_approvals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "automation_approvals_select_member" ON public.automation_approvals;
CREATE POLICY "automation_approvals_select_member"
    ON public.automation_approvals
    FOR SELECT
    USING (public.is_workspace_member(workspace_id));

DROP POLICY IF EXISTS "automation_approvals_insert_member" ON public.automation_approvals;
CREATE POLICY "automation_approvals_insert_member"
    ON public.automation_approvals
    FOR INSERT
    WITH CHECK (
        public.is_workspace_member(workspace_id)
        AND status = 'pending'
        AND decided_by IS NULL
        AND decided_at IS NULL
        AND EXISTS (
            SELECT 1 FROM public.automation_executions e
            WHERE e.id = execution_id AND e.workspace_id = automation_approvals.workspace_id
        )
        AND (
            requested_by_execution IS NULL
            OR EXISTS (
                SELECT 1 FROM public.automation_executions re
                WHERE re.id = requested_by_execution AND re.workspace_id = automation_approvals.workspace_id
            )
        )
    );

DROP POLICY IF EXISTS "automation_approvals_update_admin" ON public.automation_approvals;
CREATE POLICY "automation_approvals_update_admin"
    ON public.automation_approvals
    FOR UPDATE
    USING (
        EXISTS (
            SELECT 1 FROM public.workspace_members wm
            WHERE wm.workspace_id = automation_approvals.workspace_id
              AND wm.user_id = auth.uid()
              AND wm.role IN ('owner', 'admin')
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.workspace_members wm
            WHERE wm.workspace_id = automation_approvals.workspace_id
              AND wm.user_id = auth.uid()
              AND wm.role IN ('owner', 'admin')
        )
        AND EXISTS (
            SELECT 1 FROM public.automation_executions e
            WHERE e.id = execution_id AND e.workspace_id = automation_approvals.workspace_id
        )
    );

DROP POLICY IF EXISTS "automation_approvals_delete_admin" ON public.automation_approvals;
CREATE POLICY "automation_approvals_delete_admin"
    ON public.automation_approvals
    FOR DELETE
    USING (
        EXISTS (
            SELECT 1 FROM public.workspace_members wm
            WHERE wm.workspace_id = automation_approvals.workspace_id
              AND wm.user_id = auth.uid()
              AND wm.role IN ('owner', 'admin')
        )
    );


-- 5. internal_tasks (collaborator/internal task delegation & tracking)
CREATE TABLE IF NOT EXISTS public.internal_tasks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    execution_id UUID REFERENCES public.automation_executions(id) ON DELETE SET NULL,
    assigned_contact_id UUID REFERENCES public.contacts(id) ON DELETE SET NULL,
    assigned_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    assignee_role TEXT NOT NULL DEFAULT 'collaborateur' CHECK (
        assignee_role IN ('client', 'fournisseur', 'responsable', 'collaborateur', 'transporteur')
    ),
    assignee_name TEXT,
    assignee_phone TEXT,
    title TEXT NOT NULL,
    description TEXT,
    priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed', 'cancelled', 'overdue')),
    due_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_internal_tasks_ws_status
    ON public.internal_tasks(workspace_id, status, due_at);

CREATE INDEX IF NOT EXISTS idx_internal_tasks_exec
    ON public.internal_tasks(execution_id);

DROP TRIGGER IF EXISTS trg_internal_tasks_updated_at ON public.internal_tasks;
CREATE TRIGGER trg_internal_tasks_updated_at
    BEFORE UPDATE ON public.internal_tasks
    FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.internal_tasks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "internal_tasks_workspace_isolation" ON public.internal_tasks;
CREATE POLICY "internal_tasks_workspace_isolation"
    ON public.internal_tasks
    FOR ALL
    USING (public.is_workspace_member(workspace_id))
    WITH CHECK (
        public.is_workspace_member(workspace_id)
        AND (
            execution_id IS NULL
            OR EXISTS (
                SELECT 1 FROM public.automation_executions e
                WHERE e.id = execution_id AND e.workspace_id = internal_tasks.workspace_id
            )
        )
        AND (
            assigned_contact_id IS NULL
            OR EXISTS (
                SELECT 1 FROM public.contacts c
                WHERE c.id = assigned_contact_id AND c.workspace_id = internal_tasks.workspace_id
            )
        )
        AND (
            assigned_user_id IS NULL
            OR EXISTS (
                SELECT 1 FROM public.workspace_members wm
                WHERE wm.user_id = assigned_user_id AND wm.workspace_id = internal_tasks.workspace_id
            )
        )
    );


-- 6. automation_execution_events (immutable execution timeline & audit trail)
CREATE TABLE IF NOT EXISTS public.automation_execution_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    execution_id UUID NOT NULL REFERENCES public.automation_executions(id) ON DELETE CASCADE,
    event_type TEXT NOT NULL,
    actor_role TEXT CHECK (
        actor_role IS NULL
        OR actor_role IN (
            'client',
            'fournisseur',
            'responsable',
            'collaborateur',
            'transporteur',
            'system',
            'ai',
            'human',
            'operator'
        )
    ),
    from_status TEXT,
    to_status TEXT,
    summary TEXT NOT NULL,
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_automation_events_exec_created
    ON public.automation_execution_events(execution_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_automation_events_ws_created
    ON public.automation_execution_events(workspace_id, created_at DESC);

ALTER TABLE public.automation_execution_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "automation_execution_events_workspace_isolation" ON public.automation_execution_events;
DROP POLICY IF EXISTS "automation_execution_events_select_member" ON public.automation_execution_events;
CREATE POLICY "automation_execution_events_select_member"
    ON public.automation_execution_events
    FOR SELECT
    USING (public.is_workspace_member(workspace_id));


-- 7. automation_action_ledger (side-effect idempotency & restart safety)
CREATE TABLE IF NOT EXISTS public.automation_action_ledger (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    execution_id UUID NOT NULL REFERENCES public.automation_executions(id) ON DELETE CASCADE,
    idempotency_key TEXT NOT NULL,
    action_type TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'failed')),
    request_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    response_payload JSONB,
    external_message_id TEXT,
    error_message TEXT,
    attempt_count INTEGER NOT NULL DEFAULT 1 CHECK (attempt_count >= 1),
    claimed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    confirmed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_automation_action_ledger_ws_exec_key UNIQUE (workspace_id, execution_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_automation_ledger_exec
    ON public.automation_action_ledger(execution_id, created_at ASC);

DROP TRIGGER IF EXISTS trg_automation_action_ledger_updated_at ON public.automation_action_ledger;
CREATE TRIGGER trg_automation_action_ledger_updated_at
    BEFORE UPDATE ON public.automation_action_ledger
    FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.automation_action_ledger ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "automation_action_ledger_workspace_isolation" ON public.automation_action_ledger;
DROP POLICY IF EXISTS "automation_action_ledger_select_member" ON public.automation_action_ledger;
CREATE POLICY "automation_action_ledger_select_member"
    ON public.automation_action_ledger
    FOR SELECT
    USING (public.is_workspace_member(workspace_id));


-- Table Grants for authenticated & service_role
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.automation_processes TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.automation_executions TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.pending_wait_contexts TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.automation_approvals TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.internal_tasks TO authenticated, service_role;
REVOKE ALL ON TABLE public.automation_execution_events FROM authenticated;
GRANT SELECT ON TABLE public.automation_execution_events TO authenticated;
GRANT ALL ON TABLE public.automation_execution_events TO service_role;
REVOKE ALL ON TABLE public.automation_action_ledger FROM authenticated;
GRANT SELECT ON TABLE public.automation_action_ledger TO authenticated;
GRANT ALL ON TABLE public.automation_action_ledger TO service_role;


-- Supabase Realtime Publication
DO $$
DECLARE
    v_tbl TEXT;
BEGIN
    FOREACH v_tbl IN ARRAY ARRAY[
        'automation_processes',
        'automation_executions',
        'pending_wait_contexts',
        'automation_approvals',
        'internal_tasks',
        'automation_execution_events',
        'automation_action_ledger'
    ]
    LOOP
        IF NOT EXISTS (
            SELECT 1 FROM pg_publication_tables
            WHERE pubname = 'supabase_realtime'
              AND schemaname = 'public'
              AND tablename = v_tbl
        ) THEN
            EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_tbl);
        END IF;
    END LOOP;
EXCEPTION WHEN OTHERS THEN
    NULL;
END $$;


-- ====================================================================
-- SECTION B: WORKER RPCs (SECURITY DEFINER + WORKER SECRET + TENANT ISOLATION)
-- ====================================================================

-- 1. worker_get_automation_context
CREATE OR REPLACE FUNCTION public.worker_get_automation_context(
    p_workspace_id UUID,
    p_execution_id UUID,
    p_worker_secret TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
    v_exec public.automation_executions%ROWTYPE;
    v_proc public.automation_processes%ROWTYPE;
    v_has_proc BOOLEAN := FALSE;
    v_waits JSONB;
    v_approvals JSONB;
    v_tasks JSONB;
    v_events JSONB;
    v_ledger JSONB;
BEGIN
    IF NOT private.is_authorized_worker(p_worker_secret) THEN
        RAISE EXCEPTION 'Unauthorized worker access';
    END IF;

    SELECT * INTO v_exec
    FROM public.automation_executions
    WHERE id = p_execution_id AND workspace_id = p_workspace_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', FALSE, 'error', 'execution_not_found');
    END IF;

    SELECT * INTO v_proc
    FROM public.automation_processes
    WHERE id = v_exec.process_id AND workspace_id = p_workspace_id;
    v_has_proc := FOUND;

    SELECT COALESCE(jsonb_agg(to_jsonb(w) ORDER BY w.created_at ASC), '[]'::jsonb)
    INTO v_waits
    FROM public.pending_wait_contexts w
    WHERE w.execution_id = p_execution_id AND w.workspace_id = p_workspace_id;

    SELECT COALESCE(jsonb_agg(to_jsonb(a) ORDER BY a.created_at DESC), '[]'::jsonb)
    INTO v_approvals
    FROM public.automation_approvals a
    WHERE a.execution_id = p_execution_id AND a.workspace_id = p_workspace_id;

    SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.created_at DESC), '[]'::jsonb)
    INTO v_tasks
    FROM public.internal_tasks t
    WHERE t.execution_id = p_execution_id AND t.workspace_id = p_workspace_id;

    SELECT COALESCE(jsonb_agg(sub.ev ORDER BY sub.created_at ASC), '[]'::jsonb)
    INTO v_events
    FROM (
        SELECT to_jsonb(e) AS ev, e.created_at
        FROM public.automation_execution_events e
        WHERE e.execution_id = p_execution_id AND e.workspace_id = p_workspace_id
        ORDER BY e.created_at DESC
        LIMIT 50
    ) sub;

    SELECT COALESCE(jsonb_agg(to_jsonb(l) ORDER BY l.created_at ASC), '[]'::jsonb)
    INTO v_ledger
    FROM public.automation_action_ledger l
    WHERE l.execution_id = p_execution_id AND l.workspace_id = p_workspace_id;

    RETURN jsonb_build_object(
        'ok', TRUE,
        'execution', to_jsonb(v_exec),
        'process', CASE WHEN v_has_proc THEN to_jsonb(v_proc) ELSE NULL END,
        'waits', v_waits,
        'approvals', v_approvals,
        'tasks', v_tasks,
        'events', v_events,
        'ledger', v_ledger
    );
END;
$$;

REVOKE ALL ON FUNCTION public.worker_get_automation_context(UUID, UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.worker_get_automation_context(UUID, UUID, TEXT) TO anon, authenticated, service_role;


-- 2. worker_create_automation_execution
CREATE OR REPLACE FUNCTION public.worker_create_automation_execution(
    p_workspace_id UUID,
    p_process_id UUID,
    p_agent_id UUID DEFAULT NULL,
    p_trigger_type TEXT DEFAULT 'manual',
    p_trigger_payload JSONB DEFAULT '{}'::jsonb,
    p_initial_context JSONB DEFAULT '{}'::jsonb,
    p_worker_secret TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
    v_proc public.automation_processes%ROWTYPE;
    v_agent_id UUID;
    v_exec public.automation_executions%ROWTYPE;
BEGIN
    IF NOT private.is_authorized_worker(p_worker_secret) THEN
        RAISE EXCEPTION 'Unauthorized worker access';
    END IF;

    IF p_trigger_type NOT IN ('inbound_message', 'cron', 'interval', 'manual') THEN
        RAISE EXCEPTION 'Invalid trigger_type: %', p_trigger_type;
    END IF;

    SELECT * INTO v_proc
    FROM public.automation_processes
    WHERE id = p_process_id AND workspace_id = p_workspace_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Process % not found in workspace %', p_process_id, p_workspace_id;
    END IF;

    v_agent_id := COALESCE(p_agent_id, v_proc.agent_id);
    IF v_agent_id IS NOT NULL THEN
        IF NOT EXISTS (
            SELECT 1 FROM public.agents a
            WHERE a.id = v_agent_id AND a.workspace_id = p_workspace_id
        ) THEN
            RAISE EXCEPTION 'Agent % not found in workspace %', v_agent_id, p_workspace_id;
        END IF;
    END IF;

    INSERT INTO public.automation_executions (
        workspace_id,
        process_id,
        agent_id,
        status,
        context_state,
        active_actor_role,
        trigger_type,
        trigger_payload,
        started_at
    )
    VALUES (
        p_workspace_id,
        p_process_id,
        v_agent_id,
        'running',
        COALESCE(p_initial_context, '{}'::jsonb),
        'system',
        p_trigger_type,
        COALESCE(p_trigger_payload, '{}'::jsonb),
        NOW()
    )
    RETURNING * INTO v_exec;

    INSERT INTO public.automation_execution_events (
        workspace_id,
        execution_id,
        event_type,
        actor_role,
        from_status,
        to_status,
        summary,
        payload
    )
    VALUES (
        p_workspace_id,
        v_exec.id,
        'execution_started',
        'system',
        'ready',
        'running',
        'Execution demarree',
        jsonb_build_object('triggerType', p_trigger_type, 'processId', p_process_id)
    );

    RETURN jsonb_build_object('ok', TRUE, 'execution', to_jsonb(v_exec));
END;
$$;

REVOKE ALL ON FUNCTION public.worker_create_automation_execution(UUID, UUID, UUID, TEXT, JSONB, JSONB, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.worker_create_automation_execution(UUID, UUID, UUID, TEXT, JSONB, JSONB, TEXT) TO anon, authenticated, service_role;


-- 3. worker_transition_execution (optimistic CAS + atomic audit event)
CREATE OR REPLACE FUNCTION public.worker_transition_execution(
    p_workspace_id UUID,
    p_execution_id UUID,
    p_expected_status TEXT DEFAULT NULL,
    p_next_status TEXT DEFAULT 'running',
    p_state_patch JSONB DEFAULT '{}'::jsonb,
    p_event JSONB DEFAULT NULL,
    p_worker_secret TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
    v_exec public.automation_executions%ROWTYPE;
    v_updated public.automation_executions%ROWTYPE;
    v_next_retry TIMESTAMPTZ;
    v_next_run TIMESTAMPTZ;
    v_event_type TEXT;
    v_actor_role TEXT;
    v_summary TEXT;
BEGIN
    IF NOT private.is_authorized_worker(p_worker_secret) THEN
        RAISE EXCEPTION 'Unauthorized worker access';
    END IF;

    IF p_next_status NOT IN (
        'draft', 'ready', 'running', 'waiting_event', 'waiting_human',
        'paused', 'retrying', 'completed', 'failed', 'cancelled', 'expired'
    ) THEN
        RAISE EXCEPTION 'Invalid next_status: %', p_next_status;
    END IF;

    SELECT * INTO v_exec
    FROM public.automation_executions
    WHERE id = p_execution_id AND workspace_id = p_workspace_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', FALSE, 'error', 'execution_not_found');
    END IF;

    IF v_exec.status IN ('completed', 'failed', 'cancelled', 'expired') THEN
        RETURN jsonb_build_object(
            'ok', FALSE,
            'error', 'execution_terminal_immutable',
            'currentStatus', v_exec.status
        );
    END IF;

    IF p_expected_status IS NOT NULL AND v_exec.status <> p_expected_status THEN
        RETURN jsonb_build_object(
            'ok', FALSE,
            'error', 'status_mismatch',
            'currentStatus', v_exec.status
        );
    END IF;

    v_next_retry := CASE
        WHEN p_state_patch ? 'nextRetryAt' THEN NULLIF(p_state_patch->>'nextRetryAt', '')::timestamptz
        ELSE v_exec.next_retry_at
    END;
    v_next_run := CASE
        WHEN p_state_patch ? 'nextRunAt' THEN NULLIF(p_state_patch->>'nextRunAt', '')::timestamptz
        ELSE v_exec.next_run_at
    END;

    UPDATE public.automation_executions
    SET
        status = p_next_status,
        context_state = CASE
            WHEN p_state_patch ? 'contextState' AND jsonb_typeof(p_state_patch->'contextState') = 'object'
                THEN v_exec.context_state || (p_state_patch->'contextState')
            ELSE v_exec.context_state
        END,
        active_actor_role = CASE
            WHEN p_state_patch ? 'activeActorRole' THEN NULLIF(p_state_patch->>'activeActorRole', '')
            ELSE v_exec.active_actor_role
        END,
        current_step_summary = CASE
            WHEN p_state_patch ? 'currentStepSummary' THEN p_state_patch->>'currentStepSummary'
            ELSE v_exec.current_step_summary
        END,
        step_count = CASE
            WHEN p_state_patch ? 'stepCount' THEN (p_state_patch->>'stepCount')::integer
            WHEN p_state_patch ? 'incrementStep' AND (p_state_patch->>'incrementStep')::boolean = TRUE THEN v_exec.step_count + 1
            ELSE v_exec.step_count
        END,
        retry_count = CASE
            WHEN p_state_patch ? 'retryCount' THEN (p_state_patch->>'retryCount')::integer
            ELSE v_exec.retry_count
        END,
        next_retry_at = v_next_retry,
        next_run_at = v_next_run,
        lock_token = CASE
            WHEN p_state_patch ? 'lockToken' THEN NULLIF(p_state_patch->>'lockToken', '')
            ELSE NULL
        END,
        locked_until = CASE
            WHEN p_state_patch ? 'lockedUntil' THEN NULLIF(p_state_patch->>'lockedUntil', '')::timestamptz
            ELSE NULL
        END,
        error_message = CASE
            WHEN p_state_patch ? 'errorMessage' THEN p_state_patch->>'errorMessage'
            ELSE v_exec.error_message
        END,
        started_at = COALESCE(v_exec.started_at, CASE WHEN p_next_status = 'running' THEN NOW() ELSE NULL END),
        completed_at = CASE
            WHEN p_next_status IN ('completed', 'failed', 'cancelled', 'expired') THEN COALESCE(v_exec.completed_at, NOW())
            ELSE v_exec.completed_at
        END,
        updated_at = NOW()
    WHERE id = p_execution_id AND workspace_id = p_workspace_id
    RETURNING * INTO v_updated;

    IF p_event IS NOT NULL THEN
        v_event_type := COALESCE(NULLIF(p_event->>'eventType', ''), 'status_changed');
        v_actor_role := NULLIF(p_event->>'actorRole', '');
        v_summary := COALESCE(NULLIF(p_event->>'summary', ''), format('Transition %s -> %s', v_exec.status, p_next_status));

        INSERT INTO public.automation_execution_events (
            workspace_id,
            execution_id,
            event_type,
            actor_role,
            from_status,
            to_status,
            summary,
            payload
        )
        VALUES (
            p_workspace_id,
            p_execution_id,
            v_event_type,
            v_actor_role,
            v_exec.status,
            p_next_status,
            v_summary,
            COALESCE(p_event->'payload', '{}'::jsonb)
        );
    END IF;

    RETURN jsonb_build_object('ok', TRUE, 'execution', to_jsonb(v_updated));
END;
$$;

REVOKE ALL ON FUNCTION public.worker_transition_execution(UUID, UUID, TEXT, TEXT, JSONB, JSONB, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.worker_transition_execution(UUID, UUID, TEXT, TEXT, JSONB, JSONB, TEXT) TO anon, authenticated, service_role;


-- 4. worker_claim_action_idempotency (prevents duplicate side effects on restart/retry)
CREATE OR REPLACE FUNCTION public.worker_claim_action_idempotency(
    p_workspace_id UUID,
    p_execution_id UUID,
    p_idempotency_key TEXT,
    p_action_type TEXT,
    p_request_payload JSONB DEFAULT '{}'::jsonb,
    p_worker_secret TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
    v_row public.automation_action_ledger%ROWTYPE;
BEGIN
    IF NOT private.is_authorized_worker(p_worker_secret) THEN
        RAISE EXCEPTION 'Unauthorized worker access';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.automation_executions e
        WHERE e.id = p_execution_id AND e.workspace_id = p_workspace_id
    ) THEN
        RAISE EXCEPTION 'Execution % not found in workspace %', p_execution_id, p_workspace_id;
    END IF;

    INSERT INTO public.automation_action_ledger (
        workspace_id,
        execution_id,
        idempotency_key,
        action_type,
        status,
        request_payload,
        attempt_count,
        claimed_at
    )
    VALUES (
        p_workspace_id,
        p_execution_id,
        p_idempotency_key,
        p_action_type,
        'pending',
        COALESCE(p_request_payload, '{}'::jsonb),
        1,
        NOW()
    )
    ON CONFLICT (workspace_id, execution_id, idempotency_key) DO NOTHING
    RETURNING * INTO v_row;

    IF FOUND THEN
        RETURN jsonb_build_object(
            'ok', TRUE,
            'claimed', TRUE,
            'alreadyConfirmed', FALSE,
            'inProgress', FALSE,
            'attemptCount', v_row.attempt_count,
            'ledgerId', v_row.id
        );
    END IF;

    SELECT * INTO v_row
    FROM public.automation_action_ledger
    WHERE workspace_id = p_workspace_id
      AND execution_id = p_execution_id
      AND idempotency_key = p_idempotency_key
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Action ledger entry not found after conflict for key %', p_idempotency_key;
    END IF;

    IF v_row.status = 'confirmed' THEN
        RETURN jsonb_build_object(
            'ok', TRUE,
            'claimed', FALSE,
            'alreadyConfirmed', TRUE,
            'inProgress', FALSE,
            'responsePayload', v_row.response_payload,
            'externalMessageId', v_row.external_message_id,
            'attemptCount', v_row.attempt_count,
            'ledgerId', v_row.id
        );
    ELSIF v_row.status = 'pending' THEN
        RETURN jsonb_build_object(
            'ok', TRUE,
            'claimed', FALSE,
            'alreadyConfirmed', FALSE,
            'inProgress', TRUE,
            'attemptCount', v_row.attempt_count,
            'ledgerId', v_row.id
        );
    ELSE
        -- status = 'failed' -> allow bounded retry by re-claiming
        UPDATE public.automation_action_ledger
        SET
            status = 'pending',
            attempt_count = v_row.attempt_count + 1,
            error_message = NULL,
            claimed_at = NOW(),
            updated_at = NOW()
        WHERE id = v_row.id
        RETURNING * INTO v_row;

        RETURN jsonb_build_object(
            'ok', TRUE,
            'claimed', TRUE,
            'alreadyConfirmed', FALSE,
            'inProgress', FALSE,
            'attemptCount', v_row.attempt_count,
            'ledgerId', v_row.id
        );
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.worker_claim_action_idempotency(UUID, UUID, TEXT, TEXT, JSONB, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.worker_claim_action_idempotency(UUID, UUID, TEXT, TEXT, JSONB, TEXT) TO anon, authenticated, service_role;


-- 5. worker_complete_action_idempotency
CREATE OR REPLACE FUNCTION public.worker_complete_action_idempotency(
    p_workspace_id UUID,
    p_execution_id UUID,
    p_idempotency_key TEXT,
    p_status TEXT,
    p_response_payload JSONB DEFAULT NULL,
    p_external_message_id TEXT DEFAULT NULL,
    p_error_message TEXT DEFAULT NULL,
    p_worker_secret TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
    v_row public.automation_action_ledger%ROWTYPE;
BEGIN
    IF NOT private.is_authorized_worker(p_worker_secret) THEN
        RAISE EXCEPTION 'Unauthorized worker access';
    END IF;

    IF p_status NOT IN ('confirmed', 'failed') THEN
        RAISE EXCEPTION 'Invalid completion status: %', p_status;
    END IF;

    SELECT * INTO v_row
    FROM public.automation_action_ledger
    WHERE workspace_id = p_workspace_id
      AND execution_id = p_execution_id
      AND idempotency_key = p_idempotency_key
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', FALSE, 'error', 'ledger_entry_not_found');
    END IF;

    IF v_row.status = 'confirmed' THEN
        IF p_status = 'failed' THEN
            RETURN jsonb_build_object(
                'ok', FALSE,
                'error', 'action_already_confirmed',
                'entry', to_jsonb(v_row)
            );
        END IF;
        RETURN jsonb_build_object('ok', TRUE, 'entry', to_jsonb(v_row));
    END IF;

    UPDATE public.automation_action_ledger
    SET
        status = p_status,
        response_payload = COALESCE(p_response_payload, response_payload),
        external_message_id = COALESCE(p_external_message_id, external_message_id),
        error_message = p_error_message,
        confirmed_at = CASE WHEN p_status = 'confirmed' THEN COALESCE(confirmed_at, NOW()) ELSE NULL END,
        updated_at = NOW()
    WHERE workspace_id = p_workspace_id
      AND execution_id = p_execution_id
      AND idempotency_key = p_idempotency_key
      AND status <> 'confirmed'
    RETURNING * INTO v_row;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', FALSE, 'error', 'ledger_entry_not_found');
    END IF;

    RETURN jsonb_build_object('ok', TRUE, 'entry', to_jsonb(v_row));
END;
$$;

REVOKE ALL ON FUNCTION public.worker_complete_action_idempotency(UUID, UUID, TEXT, TEXT, JSONB, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.worker_complete_action_idempotency(UUID, UUID, TEXT, TEXT, JSONB, TEXT, TEXT, TEXT) TO anon, authenticated, service_role;


-- 6. worker_create_wait_context
CREATE OR REPLACE FUNCTION public.worker_create_wait_context(
    p_workspace_id UUID,
    p_execution_id UUID,
    p_expected_contact_id UUID DEFAULT NULL,
    p_expected_contact_phone TEXT DEFAULT NULL,
    p_expected_reply_jid TEXT DEFAULT NULL,
    p_expected_contact_role TEXT DEFAULT 'client',
    p_outbound_message_id TEXT DEFAULT NULL,
    p_correlation_id TEXT DEFAULT '',
    p_expected_response_type TEXT DEFAULT 'text',
    p_expected_criteria JSONB DEFAULT '{}'::jsonb,
    p_next_reminder_at TIMESTAMPTZ DEFAULT NULL,
    p_expires_at TIMESTAMPTZ DEFAULT NULL,
    p_worker_secret TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
    v_wait public.pending_wait_contexts%ROWTYPE;
BEGIN
    IF NOT private.is_authorized_worker(p_worker_secret) THEN
        RAISE EXCEPTION 'Unauthorized worker access';
    END IF;

    IF p_expected_contact_role NOT IN ('client', 'fournisseur', 'responsable', 'collaborateur', 'transporteur') THEN
        RAISE EXCEPTION 'Invalid expected_contact_role: %', p_expected_contact_role;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.automation_executions e
        WHERE e.id = p_execution_id AND e.workspace_id = p_workspace_id
    ) THEN
        RAISE EXCEPTION 'Execution % not found in workspace %', p_execution_id, p_workspace_id;
    END IF;

    IF p_expected_contact_id IS NOT NULL THEN
        IF NOT EXISTS (
            SELECT 1 FROM public.contacts c
            WHERE c.id = p_expected_contact_id AND c.workspace_id = p_workspace_id
        ) THEN
            RAISE EXCEPTION 'Contact % not found in workspace %', p_expected_contact_id, p_workspace_id;
        END IF;
    END IF;

    INSERT INTO public.pending_wait_contexts (
        workspace_id,
        execution_id,
        expected_contact_id,
        expected_contact_phone,
        expected_reply_jid,
        expected_contact_role,
        outbound_message_id,
        correlation_id,
        expected_response_type,
        expected_criteria,
        status,
        next_reminder_at,
        expires_at
    )
    VALUES (
        p_workspace_id,
        p_execution_id,
        p_expected_contact_id,
        p_expected_contact_phone,
        p_expected_reply_jid,
        p_expected_contact_role,
        p_outbound_message_id,
        COALESCE(NULLIF(p_correlation_id, ''), gen_random_uuid()::text),
        COALESCE(NULLIF(p_expected_response_type, ''), 'text'),
        COALESCE(p_expected_criteria, '{}'::jsonb),
        'active',
        p_next_reminder_at,
        COALESCE(p_expires_at, NOW() + INTERVAL '24 hours')
    )
    RETURNING * INTO v_wait;

    RETURN jsonb_build_object('ok', TRUE, 'waitContext', to_jsonb(v_wait));
END;
$$;

REVOKE ALL ON FUNCTION public.worker_create_wait_context(UUID, UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, TIMESTAMPTZ, TIMESTAMPTZ, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.worker_create_wait_context(UUID, UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, TIMESTAMPTZ, TIMESTAMPTZ, TEXT) TO anon, authenticated, service_role;


-- 7. worker_resolve_wait_context
CREATE OR REPLACE FUNCTION public.worker_resolve_wait_context(
    p_workspace_id UUID,
    p_wait_id UUID,
    p_status TEXT,
    p_matched_message_id UUID DEFAULT NULL,
    p_matched_payload JSONB DEFAULT NULL,
    p_next_reminder_at TIMESTAMPTZ DEFAULT NULL,
    p_increment_reminder BOOLEAN DEFAULT FALSE,
    p_resolution_note TEXT DEFAULT NULL,
    p_worker_secret TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
    v_wait public.pending_wait_contexts%ROWTYPE;
BEGIN
    IF NOT private.is_authorized_worker(p_worker_secret) THEN
        RAISE EXCEPTION 'Unauthorized worker access';
    END IF;

    IF p_status NOT IN ('active', 'matched', 'expired', 'cancelled') THEN
        RAISE EXCEPTION 'Invalid wait status: %', p_status;
    END IF;

    IF p_matched_message_id IS NOT NULL THEN
        IF NOT EXISTS (
            SELECT 1
            FROM public.messages m
            INNER JOIN public.conversations c ON c.id = m.conversation_id
            INNER JOIN public.agents a ON a.id = c.agent_id
            WHERE m.id = p_matched_message_id
              AND a.workspace_id = p_workspace_id
        ) THEN
            RAISE EXCEPTION 'Matched message % not found in workspace %', p_matched_message_id, p_workspace_id;
        END IF;
    END IF;

    SELECT * INTO v_wait
    FROM public.pending_wait_contexts
    WHERE id = p_wait_id AND workspace_id = p_workspace_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', FALSE, 'error', 'wait_not_found');
    END IF;

    IF v_wait.status = 'matched' AND p_status = 'matched' THEN
        RETURN jsonb_build_object('ok', FALSE, 'error', 'wait_already_matched', 'waitContext', to_jsonb(v_wait));
    END IF;

    IF p_status = 'matched' AND v_wait.status <> 'active' THEN
        RETURN jsonb_build_object(
            'ok', FALSE,
            'error', 'wait_not_active',
            'currentStatus', v_wait.status,
            'waitContext', to_jsonb(v_wait)
        );
    END IF;

    UPDATE public.pending_wait_contexts
    SET
        status = p_status,
        matched_message_id = COALESCE(p_matched_message_id, matched_message_id),
        matched_payload = COALESCE(p_matched_payload, matched_payload),
        matched_at = CASE WHEN p_status = 'matched' THEN COALESCE(matched_at, NOW()) ELSE matched_at END,
        next_reminder_at = CASE WHEN p_status <> 'active' THEN NULL ELSE COALESCE(p_next_reminder_at, next_reminder_at) END,
        reminder_count = CASE WHEN p_increment_reminder THEN reminder_count + 1 ELSE reminder_count END,
        resolution_note = COALESCE(p_resolution_note, resolution_note),
        updated_at = NOW()
    WHERE id = p_wait_id AND workspace_id = p_workspace_id
    RETURNING * INTO v_wait;

    RETURN jsonb_build_object('ok', TRUE, 'waitContext', to_jsonb(v_wait));
END;
$$;

REVOKE ALL ON FUNCTION public.worker_resolve_wait_context(UUID, UUID, TEXT, UUID, JSONB, TIMESTAMPTZ, BOOLEAN, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.worker_resolve_wait_context(UUID, UUID, TEXT, UUID, JSONB, TIMESTAMPTZ, BOOLEAN, TEXT, TEXT) TO anon, authenticated, service_role;


-- 8. worker_find_matching_waits (multi-wait correlation across active waits)
CREATE OR REPLACE FUNCTION public.worker_find_matching_waits(
    p_workspace_id UUID,
    p_contact_id UUID DEFAULT NULL,
    p_contact_phone TEXT DEFAULT NULL,
    p_quoted_wa_message_id TEXT DEFAULT NULL,
    p_correlation_id TEXT DEFAULT NULL,
    p_worker_secret TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
    v_norm_phone TEXT;
    v_quoted_msg_id TEXT;
    v_corr_id TEXT;
    v_matches JSONB;
BEGIN
    IF NOT private.is_authorized_worker(p_worker_secret) THEN
        RAISE EXCEPTION 'Unauthorized worker access';
    END IF;

    v_norm_phone := regexp_replace(split_part(split_part(COALESCE(p_contact_phone, ''), '@', 1), ':', 1), '[^0-9]', '', 'g');
    v_quoted_msg_id := NULLIF(p_quoted_wa_message_id, '');
    v_corr_id := NULLIF(p_correlation_id, '');

    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'wait', to_jsonb(w),
                'execution', to_jsonb(e),
                'process', jsonb_build_object(
                    'id', p.id,
                    'name', p.name,
                    'summary', p.summary,
                    'spec', p.spec
                )
            )
            ORDER BY
                (CASE WHEN v_quoted_msg_id IS NOT NULL AND w.outbound_message_id = v_quoted_msg_id THEN 0 ELSE 1 END),
                (CASE WHEN v_corr_id IS NOT NULL AND w.correlation_id = v_corr_id THEN 0 ELSE 1 END),
                w.created_at ASC
        ),
        '[]'::jsonb
    )
    INTO v_matches
    FROM public.pending_wait_contexts w
    INNER JOIN public.automation_executions e
        ON e.id = w.execution_id AND e.workspace_id = p_workspace_id
    INNER JOIN public.automation_processes p
        ON p.id = e.process_id AND p.workspace_id = p_workspace_id
    WHERE w.workspace_id = p_workspace_id
      AND w.status = 'active'
      AND w.expires_at > NOW()
      AND e.status IN ('waiting_event', 'running', 'waiting_human')
      AND (
          (v_quoted_msg_id IS NOT NULL AND w.outbound_message_id = v_quoted_msg_id)
          OR (v_corr_id IS NOT NULL AND w.correlation_id = v_corr_id)
          OR (p_contact_id IS NOT NULL AND w.expected_contact_id = p_contact_id)
          OR (
              v_norm_phone <> ''
              AND (
                  regexp_replace(COALESCE(w.expected_contact_phone, ''), '[^0-9]', '', 'g') = v_norm_phone
                  OR regexp_replace(split_part(split_part(COALESCE(w.expected_reply_jid, ''), '@', 1), ':', 1), '[^0-9]', '', 'g') = v_norm_phone
              )
          )
      );

    RETURN jsonb_build_object('ok', TRUE, 'matches', v_matches);
END;
$$;

REVOKE ALL ON FUNCTION public.worker_find_matching_waits(UUID, UUID, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.worker_find_matching_waits(UUID, UUID, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated, service_role;


-- 9. worker_create_approval
CREATE OR REPLACE FUNCTION public.worker_create_approval(
    p_workspace_id UUID,
    p_execution_id UUID,
    p_action_type TEXT,
    p_tool_name TEXT,
    p_title TEXT,
    p_summary TEXT,
    p_payload JSONB DEFAULT '{}'::jsonb,
    p_idempotency_key TEXT DEFAULT NULL,
    p_requested_by_role TEXT DEFAULT NULL,
    p_expires_at TIMESTAMPTZ DEFAULT NULL,
    p_worker_secret TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
    v_approval public.automation_approvals%ROWTYPE;
BEGIN
    IF NOT private.is_authorized_worker(p_worker_secret) THEN
        RAISE EXCEPTION 'Unauthorized worker access';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.automation_executions e
        WHERE e.id = p_execution_id AND e.workspace_id = p_workspace_id
    ) THEN
        RAISE EXCEPTION 'Execution % not found in workspace %', p_execution_id, p_workspace_id;
    END IF;

    INSERT INTO public.automation_approvals (
        workspace_id,
        execution_id,
        action_type,
        tool_name,
        title,
        summary,
        payload,
        idempotency_key,
        status,
        requested_by_execution,
        requested_by_role,
        expires_at
    )
    VALUES (
        p_workspace_id,
        p_execution_id,
        p_action_type,
        p_tool_name,
        COALESCE(p_title, ''),
        p_summary,
        COALESCE(p_payload, '{}'::jsonb),
        p_idempotency_key,
        'pending',
        p_execution_id,
        p_requested_by_role,
        p_expires_at
    )
    RETURNING * INTO v_approval;

    RETURN jsonb_build_object('ok', TRUE, 'approval', to_jsonb(v_approval));
END;
$$;

REVOKE ALL ON FUNCTION public.worker_create_approval(UUID, UUID, TEXT, TEXT, TEXT, TEXT, JSONB, TEXT, TEXT, TIMESTAMPTZ, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.worker_create_approval(UUID, UUID, TEXT, TEXT, TEXT, TEXT, JSONB, TEXT, TEXT, TIMESTAMPTZ, TEXT) TO anon, authenticated, service_role;


-- 10. worker_resolve_approval (enforces owner/admin RBAC + audit trail)
CREATE OR REPLACE FUNCTION public.worker_resolve_approval(
    p_workspace_id UUID,
    p_approval_id UUID,
    p_decision TEXT,
    p_reviewer_user_id UUID DEFAULT NULL,
    p_comment TEXT DEFAULT NULL,
    p_worker_secret TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
    v_approval public.automation_approvals%ROWTYPE;
    v_is_privileged BOOLEAN := FALSE;
BEGIN
    IF NOT private.is_authorized_worker(p_worker_secret) THEN
        RAISE EXCEPTION 'Unauthorized worker access';
    END IF;

    IF p_decision NOT IN ('approved', 'rejected', 'expired') THEN
        RAISE EXCEPTION 'Invalid approval decision: %', p_decision;
    END IF;

    IF p_decision IN ('approved', 'rejected') AND p_reviewer_user_id IS NULL THEN
        RAISE EXCEPTION 'Reviewer user_id is required for approval decision';
    END IF;

    IF p_reviewer_user_id IS NOT NULL THEN
        SELECT EXISTS (
            SELECT 1 FROM public.workspace_members wm
            WHERE wm.workspace_id = p_workspace_id
              AND wm.user_id = p_reviewer_user_id
              AND wm.role IN ('owner', 'admin')
        ) INTO v_is_privileged;

        IF NOT v_is_privileged THEN
            RAISE EXCEPTION 'Insufficient workspace role to decide approval';
        END IF;
    END IF;

    SELECT * INTO v_approval
    FROM public.automation_approvals
    WHERE id = p_approval_id AND workspace_id = p_workspace_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', FALSE, 'error', 'approval_not_found');
    END IF;

    IF v_approval.status <> 'pending' THEN
        RETURN jsonb_build_object(
            'ok', FALSE,
            'error', 'approval_already_resolved',
            'approval', to_jsonb(v_approval)
        );
    END IF;

    IF p_decision IN ('approved', 'rejected')
       AND v_approval.expires_at IS NOT NULL
       AND v_approval.expires_at <= NOW() THEN
        RAISE EXCEPTION 'Approval request has expired';
    END IF;

    UPDATE public.automation_approvals
    SET
        status = p_decision,
        decided_by = p_reviewer_user_id,
        decision_comment = p_comment,
        decided_at = NOW(),
        updated_at = NOW()
    WHERE id = p_approval_id AND workspace_id = p_workspace_id
    RETURNING * INTO v_approval;

    INSERT INTO public.automation_execution_events (
        workspace_id,
        execution_id,
        event_type,
        actor_role,
        summary,
        payload
    )
    VALUES (
        p_workspace_id,
        v_approval.execution_id,
        'approval_resolved',
        'responsable',
        format('Approbation %s: %s', v_approval.tool_name, p_decision),
        jsonb_build_object(
            'approvalId', v_approval.id,
            'decision', p_decision,
            'decidedBy', p_reviewer_user_id,
            'comment', p_comment
        )
    );

    RETURN jsonb_build_object('ok', TRUE, 'approval', to_jsonb(v_approval));
END;
$$;

REVOKE ALL ON FUNCTION public.worker_resolve_approval(UUID, UUID, TEXT, UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.worker_resolve_approval(UUID, UUID, TEXT, UUID, TEXT, TEXT) TO anon, authenticated, service_role;


-- 11. worker_claim_due_automation_jobs (atomic FOR UPDATE SKIP LOCKED across workspaces)
CREATE OR REPLACE FUNCTION public.worker_claim_due_automation_jobs(
    p_limit INT DEFAULT 10,
    p_worker_secret TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
    v_limit INT;
    v_retries JSONB;
    v_reminders JSONB;
    v_expirations JSONB;
    v_schedules JSONB;
BEGIN
    IF NOT private.is_authorized_worker(p_worker_secret) THEN
        RAISE EXCEPTION 'Unauthorized worker access';
    END IF;

    v_limit := GREATEST(1, LEAST(COALESCE(p_limit, 10), 50));

    -- 1) Due retries & stale running lock reclamation
    WITH due_retries AS (
        SELECT e.id
        FROM public.automation_executions e
        WHERE (
            (
                e.status = 'retrying'
                AND COALESCE(e.next_retry_at, e.next_run_at) IS NOT NULL
                AND COALESCE(e.next_retry_at, e.next_run_at) <= NOW()
                AND (e.locked_until IS NULL OR e.locked_until <= NOW())
            )
            OR (
                e.status = 'running'
                AND e.locked_until IS NOT NULL
                AND e.locked_until <= NOW()
            )
        )
        ORDER BY COALESCE(e.next_retry_at, e.next_run_at, e.locked_until) ASC
        LIMIT v_limit
        FOR UPDATE SKIP LOCKED
    ),
    claimed_retries AS (
        UPDATE public.automation_executions e
        SET
            status = 'running',
            next_retry_at = NULL,
            next_run_at = NULL,
            lock_token = gen_random_uuid()::text,
            locked_until = NOW() + INTERVAL '60 seconds',
            updated_at = NOW()
        FROM due_retries d
        WHERE e.id = d.id
        RETURNING e.id, e.workspace_id, e.process_id, e.agent_id, e.retry_count, e.lock_token
    )
    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'id', id,
                'workspaceId', workspace_id,
                'processId', process_id,
                'agentId', agent_id,
                'retryCount', retry_count,
                'lockToken', lock_token
            )
        ),
        '[]'::jsonb
    )
    INTO v_retries
    FROM claimed_retries;

    -- 2) Due wait reminders
    WITH due_reminders AS (
        SELECT w.id
        FROM public.pending_wait_contexts w
        WHERE w.status = 'active'
          AND w.next_reminder_at IS NOT NULL
          AND w.next_reminder_at <= NOW()
          AND w.expires_at > NOW()
        ORDER BY w.next_reminder_at ASC
        LIMIT v_limit
        FOR UPDATE SKIP LOCKED
    ),
    claimed_reminders AS (
        UPDATE public.pending_wait_contexts w
        SET
            reminder_count = w.reminder_count + 1,
            next_reminder_at = NULL,
            updated_at = NOW()
        FROM due_reminders d
        WHERE w.id = d.id
        RETURNING w.id, w.workspace_id, w.execution_id, w.expected_contact_id, w.expected_contact_phone,
                  w.expected_reply_jid, w.expected_contact_role, w.correlation_id, w.reminder_count
    )
    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'id', id,
                'workspaceId', workspace_id,
                'executionId', execution_id,
                'expectedContactId', expected_contact_id,
                'expectedContactPhone', expected_contact_phone,
                'expectedReplyJid', expected_reply_jid,
                'expectedContactRole', expected_contact_role,
                'correlationId', correlation_id,
                'reminderCount', reminder_count
            )
        ),
        '[]'::jsonb
    )
    INTO v_reminders
    FROM claimed_reminders;

    -- 3) Due wait expirations
    WITH due_expirations AS (
        SELECT w.id
        FROM public.pending_wait_contexts w
        WHERE w.status = 'active'
          AND w.expires_at <= NOW()
        ORDER BY w.expires_at ASC
        LIMIT v_limit
        FOR UPDATE SKIP LOCKED
    ),
    claimed_expirations AS (
        UPDATE public.pending_wait_contexts w
        SET
            status = 'expired',
            next_reminder_at = NULL,
            updated_at = NOW()
        FROM due_expirations d
        WHERE w.id = d.id
        RETURNING w.id, w.workspace_id, w.execution_id, w.expected_contact_role, w.correlation_id, w.expires_at
    )
    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'id', id,
                'workspaceId', workspace_id,
                'executionId', execution_id,
                'expectedContactRole', expected_contact_role,
                'correlationId', correlation_id,
                'expiresAt', expires_at
            )
        ),
        '[]'::jsonb
    )
    INTO v_expirations
    FROM claimed_expirations;

    -- 4) Due scheduled cron/interval processes
    WITH due_schedules AS (
        SELECT p.id
        FROM public.automation_processes p
        WHERE p.status = 'ready'
          AND p.trigger_type IN ('cron', 'interval')
          AND p.next_run_at IS NOT NULL
          AND p.next_run_at <= NOW()
        ORDER BY p.next_run_at ASC
        LIMIT v_limit
        FOR UPDATE SKIP LOCKED
    ),
    claimed_schedules AS (
        UPDATE public.automation_processes p
        SET
            last_run_at = NOW(),
            next_run_at = CASE
                WHEN p.trigger_type = 'interval' AND p.interval_seconds IS NOT NULL
                    THEN NOW() + make_interval(secs => p.interval_seconds)
                ELSE NOW() + INTERVAL '60 seconds'
            END,
            updated_at = NOW()
        FROM due_schedules d
        WHERE p.id = d.id
        RETURNING p.id, p.workspace_id, p.agent_id, p.name, p.trigger_type, p.cron_expression, p.interval_seconds, p.spec
    )
    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'id', id,
                'workspaceId', workspace_id,
                'agentId', agent_id,
                'name', name,
                'triggerType', trigger_type,
                'cronExpression', cron_expression,
                'intervalSeconds', interval_seconds,
                'spec', spec
            )
        ),
        '[]'::jsonb
    )
    INTO v_schedules
    FROM claimed_schedules;

    RETURN jsonb_build_object(
        'ok', TRUE,
        'retries', v_retries,
        'waitReminders', v_reminders,
        'waitExpirations', v_expirations,
        'scheduledProcesses', v_schedules
    );
END;
$$;

REVOKE ALL ON FUNCTION public.worker_claim_due_automation_jobs(INT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.worker_claim_due_automation_jobs(INT, TEXT) TO anon, authenticated, service_role;


-- 12. worker_update_process_schedule
CREATE OR REPLACE FUNCTION public.worker_update_process_schedule(
    p_workspace_id UUID,
    p_process_id UUID,
    p_next_run_at TIMESTAMPTZ,
    p_worker_secret TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
    v_proc public.automation_processes%ROWTYPE;
BEGIN
    IF NOT private.is_authorized_worker(p_worker_secret) THEN
        RAISE EXCEPTION 'Unauthorized worker access';
    END IF;

    UPDATE public.automation_processes
    SET next_run_at = p_next_run_at, updated_at = NOW()
    WHERE id = p_process_id AND workspace_id = p_workspace_id
    RETURNING * INTO v_proc;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', FALSE, 'error', 'process_not_found');
    END IF;

    RETURN jsonb_build_object('ok', TRUE, 'process', to_jsonb(v_proc));
END;
$$;

REVOKE ALL ON FUNCTION public.worker_update_process_schedule(UUID, UUID, TIMESTAMPTZ, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.worker_update_process_schedule(UUID, UUID, TIMESTAMPTZ, TEXT) TO anon, authenticated, service_role;


-- 13. worker_crud_internal_task
CREATE OR REPLACE FUNCTION public.worker_crud_internal_task(
    p_workspace_id UUID,
    p_operation TEXT,
    p_task_id UUID DEFAULT NULL,
    p_payload JSONB DEFAULT '{}'::jsonb,
    p_worker_secret TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
    v_task public.internal_tasks%ROWTYPE;
    v_tasks JSONB;
    v_role TEXT;
    v_priority TEXT;
    v_status TEXT;
BEGIN
    IF NOT private.is_authorized_worker(p_worker_secret) THEN
        RAISE EXCEPTION 'Unauthorized worker access';
    END IF;

    IF p_operation = 'create' THEN
        v_role := COALESCE(NULLIF(p_payload->>'assigneeRole', ''), 'collaborateur');
        v_priority := COALESCE(NULLIF(p_payload->>'priority', ''), 'normal');
        v_status := COALESCE(NULLIF(p_payload->>'status', ''), 'pending');

        IF v_role NOT IN ('client', 'fournisseur', 'responsable', 'collaborateur', 'transporteur') THEN
            RAISE EXCEPTION 'Invalid assignee_role: %', v_role;
        END IF;

        IF p_payload ? 'executionId' AND NULLIF(p_payload->>'executionId', '') IS NOT NULL THEN
            IF NOT EXISTS (
                SELECT 1 FROM public.automation_executions e
                WHERE e.id = (p_payload->>'executionId')::uuid AND e.workspace_id = p_workspace_id
            ) THEN
                RAISE EXCEPTION 'Execution not found in workspace';
            END IF;
        END IF;

        IF p_payload ? 'assignedContactId' AND NULLIF(p_payload->>'assignedContactId', '') IS NOT NULL THEN
            IF NOT EXISTS (
                SELECT 1 FROM public.contacts c
                WHERE c.id = (p_payload->>'assignedContactId')::uuid AND c.workspace_id = p_workspace_id
            ) THEN
                RAISE EXCEPTION 'Assigned contact not found in workspace';
            END IF;
        END IF;

        IF p_payload ? 'assignedUserId' AND NULLIF(p_payload->>'assignedUserId', '') IS NOT NULL THEN
            IF NOT EXISTS (
                SELECT 1 FROM public.workspace_members wm
                WHERE wm.user_id = (p_payload->>'assignedUserId')::uuid AND wm.workspace_id = p_workspace_id
            ) THEN
                RAISE EXCEPTION 'Assigned user is not a member of workspace';
            END IF;
        END IF;

        INSERT INTO public.internal_tasks (
            workspace_id,
            execution_id,
            assigned_contact_id,
            assigned_user_id,
            assignee_role,
            assignee_name,
            assignee_phone,
            title,
            description,
            priority,
            status,
            due_at,
            metadata
        )
        VALUES (
            p_workspace_id,
            NULLIF(p_payload->>'executionId', '')::uuid,
            NULLIF(p_payload->>'assignedContactId', '')::uuid,
            NULLIF(p_payload->>'assignedUserId', '')::uuid,
            v_role,
            NULLIF(p_payload->>'assigneeName', ''),
            NULLIF(p_payload->>'assigneePhone', ''),
            COALESCE(NULLIF(p_payload->>'title', ''), 'Tache interne'),
            NULLIF(p_payload->>'description', ''),
            v_priority,
            v_status,
            NULLIF(p_payload->>'dueAt', '')::timestamptz,
            COALESCE(p_payload->'metadata', '{}'::jsonb)
        )
        RETURNING * INTO v_task;

        RETURN jsonb_build_object('ok', TRUE, 'task', to_jsonb(v_task));

    ELSIF p_operation = 'get' THEN
        SELECT * INTO v_task
        FROM public.internal_tasks
        WHERE id = p_task_id AND workspace_id = p_workspace_id;

        IF NOT FOUND THEN
            RETURN jsonb_build_object('ok', FALSE, 'error', 'task_not_found');
        END IF;
        RETURN jsonb_build_object('ok', TRUE, 'task', to_jsonb(v_task));

    ELSIF p_operation = 'list' THEN
        SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.due_at ASC NULLS LAST, t.created_at DESC), '[]'::jsonb)
        INTO v_tasks
        FROM public.internal_tasks t
        WHERE t.workspace_id = p_workspace_id
          AND (NULLIF(p_payload->>'status', '') IS NULL OR t.status = p_payload->>'status')
          AND (NULLIF(p_payload->>'executionId', '') IS NULL OR t.execution_id = (p_payload->>'executionId')::uuid);

        RETURN jsonb_build_object('ok', TRUE, 'tasks', v_tasks);

    ELSIF p_operation IN ('update', 'complete', 'cancel') THEN
        SELECT * INTO v_task
        FROM public.internal_tasks
        WHERE id = p_task_id AND workspace_id = p_workspace_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RETURN jsonb_build_object('ok', FALSE, 'error', 'task_not_found');
        END IF;

        IF p_payload ? 'assignedContactId' AND NULLIF(p_payload->>'assignedContactId', '') IS NOT NULL THEN
            IF NOT EXISTS (
                SELECT 1 FROM public.contacts c
                WHERE c.id = (p_payload->>'assignedContactId')::uuid AND c.workspace_id = p_workspace_id
            ) THEN
                RAISE EXCEPTION 'Assigned contact not found in workspace';
            END IF;
        END IF;

        IF p_payload ? 'assignedUserId' AND NULLIF(p_payload->>'assignedUserId', '') IS NOT NULL THEN
            IF NOT EXISTS (
                SELECT 1 FROM public.workspace_members wm
                WHERE wm.user_id = (p_payload->>'assignedUserId')::uuid AND wm.workspace_id = p_workspace_id
            ) THEN
                RAISE EXCEPTION 'Assigned user is not a member of workspace';
            END IF;
        END IF;

        v_status := CASE
            WHEN p_operation = 'complete' THEN 'completed'
            WHEN p_operation = 'cancel' THEN 'cancelled'
            ELSE COALESCE(NULLIF(p_payload->>'status', ''), v_task.status)
        END;

        UPDATE public.internal_tasks
        SET
            assigned_contact_id = CASE
                WHEN p_payload ? 'assignedContactId' THEN NULLIF(p_payload->>'assignedContactId', '')::uuid
                ELSE assigned_contact_id
            END,
            assigned_user_id = CASE
                WHEN p_payload ? 'assignedUserId' THEN NULLIF(p_payload->>'assignedUserId', '')::uuid
                ELSE assigned_user_id
            END,
            title = COALESCE(NULLIF(p_payload->>'title', ''), title),
            description = CASE WHEN p_payload ? 'description' THEN p_payload->>'description' ELSE description END,
            priority = COALESCE(NULLIF(p_payload->>'priority', ''), priority),
            status = v_status,
            due_at = CASE WHEN p_payload ? 'dueAt' THEN NULLIF(p_payload->>'dueAt', '')::timestamptz ELSE due_at END,
            completed_at = CASE WHEN v_status = 'completed' THEN COALESCE(completed_at, NOW()) ELSE completed_at END,
            metadata = CASE
                WHEN p_payload ? 'metadata' AND jsonb_typeof(p_payload->'metadata') = 'object'
                    THEN metadata || (p_payload->'metadata')
                ELSE metadata
            END,
            updated_at = NOW()
        WHERE id = p_task_id AND workspace_id = p_workspace_id
        RETURNING * INTO v_task;

        RETURN jsonb_build_object('ok', TRUE, 'task', to_jsonb(v_task));
    ELSE
        RAISE EXCEPTION 'Invalid operation: %', p_operation;
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.worker_crud_internal_task(UUID, TEXT, UUID, JSONB, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.worker_crud_internal_task(UUID, TEXT, UUID, JSONB, TEXT) TO anon, authenticated, service_role;


-- 14. worker_query_products (targets public.products + public.product_variants)
CREATE OR REPLACE FUNCTION public.worker_query_products(
    p_workspace_id UUID,
    p_query TEXT DEFAULT NULL,
    p_only_active BOOLEAN DEFAULT TRUE,
    p_in_stock_only BOOLEAN DEFAULT FALSE,
    p_limit INT DEFAULT 25,
    p_worker_secret TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
    v_limit INT;
    v_rows JSONB;
BEGIN
    IF NOT private.is_authorized_worker(p_worker_secret) THEN
        RAISE EXCEPTION 'Unauthorized worker access';
    END IF;

    v_limit := GREATEST(1, LEAST(COALESCE(p_limit, 25), 100));

    SELECT COALESCE(jsonb_agg(sub.item), '[]'::jsonb)
    INTO v_rows
    FROM (
        SELECT jsonb_build_object(
            'id', p.id,
            'workspaceId', p.workspace_id,
            'title', p.title,
            'slug', p.slug,
            'description', p.description,
            'basePriceXaf', p.base_price_xaf,
            'sku', p.sku,
            'isActive', p.is_active,
            'stockQuantity', p.stock_quantity,
            'trackStock', p.track_stock,
            'hasVariants', p.has_variants,
            'variants', COALESCE((
                SELECT jsonb_agg(jsonb_build_object(
                    'id', v.id,
                    'title', v.title,
                    'sku', v.sku,
                    'priceXaf', v.price_xaf,
                    'stockQuantity', v.stock_quantity,
                    'trackStock', v.track_stock,
                    'attributes', v.attributes,
                    'isActive', v.is_active
                ))
                FROM public.product_variants v
                WHERE v.product_id = p.id
                  AND v.workspace_id = p_workspace_id
                  AND (NOT COALESCE(p_only_active, TRUE) OR v.is_active = TRUE)
            ), '[]'::jsonb)
        ) AS item
        FROM public.products p
        WHERE p.workspace_id = p_workspace_id
          AND (NOT COALESCE(p_only_active, TRUE) OR p.is_active = TRUE)
          AND (NOT COALESCE(p_in_stock_only, FALSE) OR p.track_stock = FALSE OR p.stock_quantity > 0)
          AND (
              p_query IS NULL
              OR btrim(p_query) = ''
              OR p.title ILIKE '%' || btrim(p_query) || '%'
              OR COALESCE(p.sku, '') ILIKE '%' || btrim(p_query) || '%'
              OR COALESCE(p.description, '') ILIKE '%' || btrim(p_query) || '%'
          )
        ORDER BY p.created_at DESC
        LIMIT v_limit
    ) sub;

    RETURN jsonb_build_object('ok', TRUE, 'products', v_rows);
END;
$$;

REVOKE ALL ON FUNCTION public.worker_query_products(UUID, TEXT, BOOLEAN, BOOLEAN, INT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.worker_query_products(UUID, TEXT, BOOLEAN, BOOLEAN, INT, TEXT) TO anon, authenticated, service_role;


-- 15. worker_query_store_orders
CREATE OR REPLACE FUNCTION public.worker_query_store_orders(
    p_workspace_id UUID,
    p_order_id UUID DEFAULT NULL,
    p_order_number TEXT DEFAULT NULL,
    p_customer_phone TEXT DEFAULT NULL,
    p_order_status TEXT DEFAULT NULL,
    p_limit INT DEFAULT 20,
    p_worker_secret TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
    v_limit INT;
    v_norm_phone TEXT;
    v_rows JSONB;
BEGIN
    IF NOT private.is_authorized_worker(p_worker_secret) THEN
        RAISE EXCEPTION 'Unauthorized worker access';
    END IF;

    v_limit := GREATEST(1, LEAST(COALESCE(p_limit, 20), 100));
    v_norm_phone := regexp_replace(COALESCE(p_customer_phone, ''), '[^0-9]', '', 'g');

    SELECT COALESCE(jsonb_agg(sub.item), '[]'::jsonb)
    INTO v_rows
    FROM (
        SELECT jsonb_build_object(
            'id', o.id,
            'workspaceId', o.workspace_id,
            'orderNumber', o.order_number,
            'customerName', o.customer_name,
            'customerPhone', o.customer_phone,
            'customerEmail', o.customer_email,
            'deliveryMethod', o.delivery_method,
            'deliveryAddress', o.delivery_address,
            'deliveryFeeXaf', o.delivery_fee_xaf,
            'subtotalXaf', o.subtotal_xaf,
            'totalAmountXaf', o.total_amount_xaf,
            'paymentMethod', o.payment_method,
            'paymentStatus', o.payment_status,
            'orderStatus', o.order_status,
            'notes', o.notes,
            'createdAt', o.created_at,
            'items', COALESCE((
                SELECT jsonb_agg(jsonb_build_object(
                    'id', oi.id,
                    'productId', oi.product_id,
                    'variantId', oi.variant_id,
                    'productTitle', oi.product_title,
                    'variantTitle', oi.variant_title,
                    'sku', oi.sku,
                    'quantity', oi.quantity,
                    'unitPriceXaf', oi.unit_price_xaf,
                    'totalPriceXaf', oi.total_price_xaf
                ))
                FROM public.store_order_items oi
                WHERE oi.order_id = o.id AND oi.workspace_id = p_workspace_id
            ), '[]'::jsonb)
        ) AS item
        FROM public.store_orders o
        WHERE o.workspace_id = p_workspace_id
          AND (p_order_id IS NULL OR o.id = p_order_id)
          AND (p_order_number IS NULL OR o.order_number = p_order_number)
          AND (p_order_status IS NULL OR o.order_status = p_order_status)
          AND (v_norm_phone = '' OR regexp_replace(o.customer_phone, '[^0-9]', '', 'g') = v_norm_phone)
        ORDER BY o.created_at DESC
        LIMIT v_limit
    ) sub;

    RETURN jsonb_build_object('ok', TRUE, 'orders', v_rows);
END;
$$;

REVOKE ALL ON FUNCTION public.worker_query_store_orders(UUID, UUID, TEXT, TEXT, TEXT, INT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.worker_query_store_orders(UUID, UUID, TEXT, TEXT, TEXT, INT, TEXT) TO anon, authenticated, service_role;


-- 16. worker_update_store_order_status_safe (mirrors 000010 without auth.uid() dependency)
CREATE OR REPLACE FUNCTION public.worker_update_store_order_status_safe(
    p_workspace_id UUID,
    p_order_id UUID,
    p_order_status TEXT DEFAULT NULL,
    p_payment_status TEXT DEFAULT NULL,
    p_notes TEXT DEFAULT NULL,
    p_worker_secret TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
    v_order public.store_orders%ROWTYPE;
    v_item RECORD;
BEGIN
    IF NOT private.is_authorized_worker(p_worker_secret) THEN
        RAISE EXCEPTION 'Unauthorized worker access';
    END IF;

    SELECT * INTO v_order
    FROM public.store_orders
    WHERE id = p_order_id AND workspace_id = p_workspace_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Commande introuvable : %', p_order_id USING ERRCODE = 'P0002';
    END IF;

    IF p_order_status IS NOT NULL
       AND p_order_status NOT IN ('pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled') THEN
        RAISE EXCEPTION 'Statut de commande invalide : %', p_order_status USING ERRCODE = '22023';
    END IF;

    IF p_payment_status IS NOT NULL
       AND p_payment_status NOT IN ('pending_verification', 'paid', 'failed', 'refunded') THEN
        RAISE EXCEPTION 'Statut de paiement invalide : %', p_payment_status USING ERRCODE = '22023';
    END IF;

    IF v_order.order_status = 'cancelled' AND p_order_status IS NOT NULL AND p_order_status <> 'cancelled' THEN
        RAISE EXCEPTION 'Une commande annulee ne peut pas etre reactivee' USING ERRCODE = '22023';
    END IF;

    IF p_order_status = 'cancelled' AND v_order.order_status <> 'cancelled' THEN
        FOR v_item IN
            SELECT product_id, variant_id, quantity
            FROM public.store_order_items
            WHERE order_id = p_order_id AND workspace_id = p_workspace_id
        LOOP
            IF v_item.variant_id IS NOT NULL THEN
                UPDATE public.product_variants
                SET stock_quantity = stock_quantity + v_item.quantity, updated_at = NOW()
                WHERE id = v_item.variant_id AND workspace_id = p_workspace_id AND track_stock = TRUE;
            ELSIF v_item.product_id IS NOT NULL THEN
                UPDATE public.products
                SET stock_quantity = stock_quantity + v_item.quantity, updated_at = NOW()
                WHERE id = v_item.product_id AND workspace_id = p_workspace_id AND track_stock = TRUE;
            END IF;
        END LOOP;
    END IF;

    UPDATE public.store_orders
    SET
        order_status = COALESCE(p_order_status, order_status),
        payment_status = COALESCE(p_payment_status, payment_status),
        notes = CASE WHEN p_notes IS NOT NULL THEN p_notes ELSE notes END,
        updated_at = NOW()
    WHERE id = p_order_id AND workspace_id = p_workspace_id;

    RETURN jsonb_build_object(
        'ok', TRUE,
        'orderId', p_order_id,
        'workspaceId', p_workspace_id,
        'orderStatus', COALESCE(p_order_status, v_order.order_status),
        'paymentStatus', COALESCE(p_payment_status, v_order.payment_status)
    );
END;
$$;

REVOKE ALL ON FUNCTION public.worker_update_store_order_status_safe(UUID, UUID, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.worker_update_store_order_status_safe(UUID, UUID, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated, service_role;


-- 17. worker_query_contacts
CREATE OR REPLACE FUNCTION public.worker_query_contacts(
    p_workspace_id UUID,
    p_contact_id UUID DEFAULT NULL,
    p_phone TEXT DEFAULT NULL,
    p_query TEXT DEFAULT NULL,
    p_limit INT DEFAULT 25,
    p_worker_secret TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
    v_limit INT;
    v_norm_phone TEXT;
    v_rows JSONB;
BEGIN
    IF NOT private.is_authorized_worker(p_worker_secret) THEN
        RAISE EXCEPTION 'Unauthorized worker access';
    END IF;

    v_limit := GREATEST(1, LEAST(COALESCE(p_limit, 25), 100));
    v_norm_phone := regexp_replace(COALESCE(p_phone, ''), '[^0-9]', '', 'g');

    SELECT COALESCE(jsonb_agg(to_jsonb(sub)), '[]'::jsonb)
    INTO v_rows
    FROM (
        SELECT c.id, c.workspace_id, c.phone_number, c.display_name, c.created_at, c.updated_at
        FROM public.contacts c
        WHERE c.workspace_id = p_workspace_id
          AND (p_contact_id IS NULL OR c.id = p_contact_id)
          AND (v_norm_phone = '' OR regexp_replace(c.phone_number, '[^0-9]', '', 'g') = v_norm_phone)
          AND (
              p_query IS NULL
              OR btrim(p_query) = ''
              OR COALESCE(c.display_name, '') ILIKE '%' || btrim(p_query) || '%'
              OR c.phone_number ILIKE '%' || btrim(p_query) || '%'
          )
        ORDER BY c.updated_at DESC
        LIMIT v_limit
    ) sub;

    RETURN jsonb_build_object('ok', TRUE, 'contacts', v_rows);
END;
$$;

REVOKE ALL ON FUNCTION public.worker_query_contacts(UUID, UUID, TEXT, TEXT, INT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.worker_query_contacts(UUID, UUID, TEXT, TEXT, INT, TEXT) TO anon, authenticated, service_role;


-- 18. worker_get_workspace_byok_agent
CREATE OR REPLACE FUNCTION public.worker_get_workspace_byok_agent(
    p_workspace_id UUID,
    p_agent_id UUID DEFAULT NULL,
    p_worker_secret TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
    v_agent public.agents%ROWTYPE;
    v_cred public.ai_credentials%ROWTYPE;
    v_has_cred BOOLEAN := FALSE;
BEGIN
    IF NOT private.is_authorized_worker(p_worker_secret) THEN
        RAISE EXCEPTION 'Unauthorized worker access';
    END IF;

    IF p_agent_id IS NOT NULL THEN
        SELECT * INTO v_agent
        FROM public.agents
        WHERE id = p_agent_id AND workspace_id = p_workspace_id;
    ELSE
        SELECT * INTO v_agent
        FROM public.agents
        WHERE workspace_id = p_workspace_id
        ORDER BY (CASE WHEN status IN ('active', 'connected') THEN 0 ELSE 1 END), updated_at DESC
        LIMIT 1;
    END IF;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', FALSE, 'error', 'agent_not_found');
    END IF;

    IF v_agent.ai_credential_id IS NOT NULL THEN
        SELECT *
        INTO v_cred
        FROM public.ai_credentials
        WHERE id = v_agent.ai_credential_id
          AND workspace_id = p_workspace_id
          AND is_valid = TRUE;
        v_has_cred := FOUND;
    END IF;

    IF NOT v_has_cred THEN
        SELECT *
        INTO v_cred
        FROM public.ai_credentials
        WHERE workspace_id = p_workspace_id
          AND provider = v_agent.ai_provider
          AND is_valid = TRUE
        ORDER BY updated_at DESC
        LIMIT 1;
        v_has_cred := FOUND;
    END IF;

    RETURN jsonb_build_object(
        'ok', TRUE,
        'agent', jsonb_build_object(
            'id', v_agent.id,
            'workspaceId', v_agent.workspace_id,
            'name', v_agent.name,
            'primaryLanguage', v_agent.primary_language,
            'aiProvider', v_agent.ai_provider,
            'aiModel', v_agent.ai_model,
            'aiTemperature', v_agent.ai_temperature,
            'status', v_agent.status
        ),
        'credential', CASE
            WHEN v_has_cred THEN jsonb_build_object(
                'id', v_cred.id,
                'provider', v_cred.provider,
                'encryptedApiKey', v_cred.encrypted_api_key
            )
            ELSE NULL
        END
    );
END;
$$;

REVOKE ALL ON FUNCTION public.worker_get_workspace_byok_agent(UUID, UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.worker_get_workspace_byok_agent(UUID, UUID, TEXT) TO anon, authenticated, service_role;


-- 19. worker_query_workspace_business_data (strict parameterized dispatcher, zero dynamic SQL)
CREATE OR REPLACE FUNCTION public.worker_query_workspace_business_data(
    p_workspace_id UUID,
    p_entity TEXT,
    p_filters JSONB DEFAULT '{}'::jsonb,
    p_limit INT DEFAULT 25,
    p_worker_secret TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
    v_limit INT;
    v_rows JSONB;
BEGIN
    IF NOT private.is_authorized_worker(p_worker_secret) THEN
        RAISE EXCEPTION 'Unauthorized worker access';
    END IF;

    v_limit := GREATEST(1, LEAST(COALESCE(p_limit, 25), 100));

    IF p_entity = 'products' THEN
        RETURN public.worker_query_products(
            p_workspace_id,
            NULLIF(p_filters->>'query', ''),
            COALESCE((p_filters->>'onlyActive')::boolean, TRUE),
            COALESCE((p_filters->>'inStockOnly')::boolean, FALSE),
            v_limit,
            p_worker_secret
        );

    ELSIF p_entity = 'store_orders' THEN
        RETURN public.worker_query_store_orders(
            p_workspace_id,
            NULLIF(p_filters->>'orderId', '')::uuid,
            NULLIF(p_filters->>'orderNumber', ''),
            NULLIF(p_filters->>'customerPhone', ''),
            NULLIF(p_filters->>'orderStatus', ''),
            v_limit,
            p_worker_secret
        );

    ELSIF p_entity = 'contacts' THEN
        RETURN public.worker_query_contacts(
            p_workspace_id,
            NULLIF(p_filters->>'contactId', '')::uuid,
            NULLIF(p_filters->>'phone', ''),
            NULLIF(p_filters->>'query', ''),
            v_limit,
            p_worker_secret
        );

    ELSIF p_entity = 'conversations' THEN
        SELECT COALESCE(jsonb_agg(to_jsonb(sub)), '[]'::jsonb)
        INTO v_rows
        FROM (
            SELECT
                c.id,
                c.agent_id,
                c.contact_id,
                c.control_mode,
                c.preferred_language,
                c.last_message_at,
                c.unread_count,
                ct.phone_number AS contact_phone,
                ct.display_name AS contact_name
            FROM public.conversations c
            INNER JOIN public.agents a
                ON a.id = c.agent_id AND a.workspace_id = p_workspace_id
            INNER JOIN public.contacts ct
                ON ct.id = c.contact_id AND ct.workspace_id = p_workspace_id
            WHERE (NULLIF(p_filters->>'conversationId', '') IS NULL OR c.id = (p_filters->>'conversationId')::uuid)
              AND (NULLIF(p_filters->>'contactId', '') IS NULL OR c.contact_id = (p_filters->>'contactId')::uuid)
            ORDER BY c.last_message_at DESC NULLS LAST
            LIMIT v_limit
        ) sub;

        RETURN jsonb_build_object('ok', TRUE, 'conversations', v_rows);

    ELSIF p_entity = 'messages' THEN
        SELECT COALESCE(jsonb_agg(to_jsonb(sub)), '[]'::jsonb)
        INTO v_rows
        FROM (
            SELECT
                m.id,
                m.conversation_id,
                m.wa_message_id,
                m.sender_type,
                m.message_type,
                m.content,
                m.delivery_status,
                m.created_at
            FROM public.messages m
            INNER JOIN public.conversations c
                ON c.id = m.conversation_id
            INNER JOIN public.agents a
                ON a.id = c.agent_id AND a.workspace_id = p_workspace_id
            WHERE (NULLIF(p_filters->>'conversationId', '') IS NULL OR m.conversation_id = (p_filters->>'conversationId')::uuid)
            ORDER BY m.created_at DESC
            LIMIT v_limit
        ) sub;

        RETURN jsonb_build_object('ok', TRUE, 'messages', v_rows);

    ELSE
        RAISE EXCEPTION 'Unsupported business entity: %', p_entity;
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.worker_query_workspace_business_data(UUID, TEXT, JSONB, INT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.worker_query_workspace_business_data(UUID, TEXT, JSONB, INT, TEXT) TO anon, authenticated, service_role;
