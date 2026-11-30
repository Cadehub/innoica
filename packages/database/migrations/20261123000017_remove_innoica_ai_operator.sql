-- ====================================================================
-- INNOICA — Suppression Complète du Module AI Operator
-- Migration: 20261123000017_remove_innoica_ai_operator.sql
-- ====================================================================

-- 1. Supprimer les colonnes et contraintes ajoutées aux tables d'automatisation
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'automation_executions' AND column_name = 'conversation_id'
    ) THEN
        ALTER TABLE public.automation_executions DROP COLUMN conversation_id;
    END IF;

    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'automation_executions' AND column_name = 'delegation_id'
    ) THEN
        ALTER TABLE public.automation_executions DROP COLUMN delegation_id;
    END IF;

    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'automation_processes' AND column_name = 'conversation_id'
    ) THEN
        ALTER TABLE public.automation_processes DROP COLUMN conversation_id;
    END IF;
END $$;

-- 2. Retirer des publications Realtime
DO $$
DECLARE
    v_tbl TEXT;
BEGIN
    FOREACH v_tbl IN ARRAY ARRAY[
        'agent_conversations',
        'agent_messages',
        'agent_permissions',
        'agent_memory',
        'agent_delegations'
    ]
    LOOP
        IF EXISTS (
            SELECT 1 FROM pg_publication_tables
            WHERE pubname = 'supabase_realtime'
              AND schemaname = 'public'
              AND tablename = v_tbl
        ) THEN
            EXECUTE format('ALTER PUBLICATION supabase_realtime DROP TABLE public.%I', v_tbl);
        END IF;
    END LOOP;
EXCEPTION WHEN OTHERS THEN
    NULL;
END $$;

-- 3. Supprimer les tables de l'Opérateur IA
DROP TABLE IF EXISTS public.agent_messages CASCADE;
DROP TABLE IF EXISTS public.agent_conversations CASCADE;
DROP TABLE IF EXISTS public.agent_delegations CASCADE;
DROP TABLE IF EXISTS public.agent_memory CASCADE;
DROP TABLE IF EXISTS public.agent_permissions CASCADE;

-- 4. Supprimer les RPCs worker_operator_*
DROP FUNCTION IF EXISTS public.worker_operator_get_agent_context CASCADE;
DROP FUNCTION IF EXISTS public.worker_operator_ensure_conversation CASCADE;
DROP FUNCTION IF EXISTS public.worker_operator_record_message CASCADE;
DROP FUNCTION IF EXISTS public.worker_operator_check_permission CASCADE;
DROP FUNCTION IF EXISTS public.worker_operator_set_permission CASCADE;
DROP FUNCTION IF EXISTS public.worker_operator_get_agent_permissions CASCADE;
DROP FUNCTION IF EXISTS public.worker_operator_upsert_memory CASCADE;
DROP FUNCTION IF EXISTS public.worker_operator_query_memories CASCADE;
DROP FUNCTION IF EXISTS public.worker_operator_delegate_task CASCADE;
DROP FUNCTION IF EXISTS public.worker_operator_complete_delegation CASCADE;
DROP FUNCTION IF EXISTS public.worker_operator_update_contact CASCADE;
