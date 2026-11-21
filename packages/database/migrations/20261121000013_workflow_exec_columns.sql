-- Colonnes utilisees par services/ai-runtime/src/automation/engine.ts (workflows en attente)
ALTER TABLE public.workflow_executions
  ADD COLUMN IF NOT EXISTS correlation_id TEXT,
  ADD COLUMN IF NOT EXISTS expected_sender_phone TEXT;

CREATE INDEX IF NOT EXISTS idx_workflow_executions_waiting_sender
  ON public.workflow_executions (status, expected_sender_phone)
  WHERE status = 'waiting';
