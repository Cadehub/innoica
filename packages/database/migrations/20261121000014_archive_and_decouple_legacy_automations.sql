-- ====================================================================
-- INNOICA WhatsApp Agents v2.0 — Decouple & Archive Legacy Automations
-- Migration: 20261121000014_archive_and_decouple_legacy_automations.sql
-- Safely moves legacy workflow tables to read-only archive tables
-- Preserves all business data (contacts, conversations, messages, groups, stores)
-- ====================================================================

-- 1. Drop active triggers on legacy workflow tables
DROP TRIGGER IF EXISTS trg_workflow_defs_updated_at ON public.workflow_definitions;

-- 2. Drop legacy foreign key constraints
ALTER TABLE IF EXISTS public.workflow_executions DROP CONSTRAINT IF EXISTS workflow_executions_workflow_id_fkey;
ALTER TABLE IF EXISTS public.workflow_execution_logs DROP CONSTRAINT IF EXISTS workflow_execution_logs_execution_id_fkey;
ALTER TABLE IF EXISTS public.workflow_approvals DROP CONSTRAINT IF EXISTS workflow_approvals_execution_id_fkey;
ALTER TABLE IF EXISTS public.workflow_webhooks DROP CONSTRAINT IF EXISTS workflow_webhooks_workflow_id_fkey;

-- 3. Archive legacy tables cleanly without losing any historical audit trail
DO $$
BEGIN
    IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'workflow_definitions') THEN
        ALTER TABLE public.workflow_definitions RENAME TO legacy_workflow_definitions_archive;
    END IF;

    IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'workflow_executions') THEN
        ALTER TABLE public.workflow_executions RENAME TO legacy_workflow_executions_archive;
    END IF;

    IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'workflow_execution_logs') THEN
        ALTER TABLE public.workflow_execution_logs RENAME TO legacy_workflow_execution_logs_archive;
    END IF;

    IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'workflow_approvals') THEN
        ALTER TABLE public.workflow_approvals RENAME TO legacy_workflow_approvals_archive;
    END IF;

    IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'workflow_webhooks') THEN
        ALTER TABLE public.workflow_webhooks RENAME TO legacy_workflow_webhooks_archive;
    END IF;
END $$;

-- 4. Enable RLS on archived tables for security isolation
ALTER TABLE IF EXISTS public.legacy_workflow_definitions_archive ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.legacy_workflow_executions_archive ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.legacy_workflow_execution_logs_archive ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.legacy_workflow_approvals_archive ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.legacy_workflow_webhooks_archive ENABLE ROW LEVEL SECURITY;

-- 5. Drop outdated policies on the renamed archive tables
DROP POLICY IF EXISTS "Members manage workflow_definitions" ON public.legacy_workflow_definitions_archive;
DROP POLICY IF EXISTS "Members view workflow_executions" ON public.legacy_workflow_executions_archive;
DROP POLICY IF EXISTS "Members view workflow_execution_logs" ON public.legacy_workflow_execution_logs_archive;
DROP POLICY IF EXISTS "Members manage workflow_approvals" ON public.legacy_workflow_approvals_archive;
DROP POLICY IF EXISTS "Members manage workflow_webhooks" ON public.legacy_workflow_webhooks_archive;

-- Create read-only workspace isolation policies for the archived tables
DO $$
BEGIN
    IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'legacy_workflow_definitions_archive') THEN
        CREATE POLICY "Members view legacy_workflow_definitions_archive" ON public.legacy_workflow_definitions_archive
            FOR SELECT USING (public.is_workspace_member(workspace_id));
    END IF;

    IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'legacy_workflow_executions_archive') THEN
        CREATE POLICY "Members view legacy_workflow_executions_archive" ON public.legacy_workflow_executions_archive
            FOR SELECT USING (public.is_workspace_member(workspace_id));
    END IF;
END $$;

-- 6. WhatsApp Group & Channel configurations remain active and fully preserved
-- Verify whatsapp_group_configs and whatsapp_channel_configs remain untouched
