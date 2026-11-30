// ====================================================================
// INNOICA WhatsApp Agents v2.2 — Universal Automation Engine
// Automation Scheduler & Sweeper: Cron Triggers, Wait Reminders & Timeouts
// ====================================================================

import type { createWorkerSupabaseClient } from '@innoica/database';
import type { UniversalAutomationOrchestrator } from './orchestrator-engine.js';
import type { ToolRegistry } from './tool-registry.js';

type SupabaseClient = ReturnType<typeof createWorkerSupabaseClient>;

export interface SweepResults {
  retriesClaimed: number;
  remindersSent: number;
  expirationsHandled: number;
  schedulesStarted: number;
}

export class AutomationScheduler {
  private timer: NodeJS.Timeout | null = null;
  private isSweeping = false;

  constructor(
    private supabase: SupabaseClient,
    private orchestrator: UniversalAutomationOrchestrator,
    private toolRegistry: ToolRegistry,
    private whatsappWorkerUrl: string,
    private workerSecret: string
  ) {}

  public start(intervalMs = 30000): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.sweepOnce().catch((err) => {
        console.error('[AutomationScheduler] Erreur de cycle de sweep:', err);
      });
    }, intervalMs);
    console.info(`[AutomationScheduler] Sweeper démarré (intervalle: ${intervalMs}ms)`);
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
      console.info('[AutomationScheduler] Sweeper arrêté');
    }
  }

  public async sweepOnce(limit = 20): Promise<SweepResults> {
    if (this.isSweeping) {
      return { retriesClaimed: 0, remindersSent: 0, expirationsHandled: 0, schedulesStarted: 0 };
    }
    this.isSweeping = true;

    try {
      const { data, error } = await this.supabase.rpc('worker_claim_due_automation_jobs', {
        p_limit: limit,
        p_worker_secret: this.workerSecret,
      });

      if (error) {
        throw new Error(`worker_claim_due_automation_jobs RPC failed: ${error.message}`);
      }

      const res = (data || {}) as {
        retries?: any[];
        waitReminders?: any[];
        waitExpirations?: any[];
        scheduledProcesses?: any[];
      };

      const retries = res.retries || [];
      const waitReminders = res.waitReminders || [];
      const waitExpirations = res.waitExpirations || [];
      const scheduledProcesses = res.scheduledProcesses || [];

      // 1. Process retries
      for (const retryJob of retries) {
        this.orchestrator
          .executeRun({
            workspaceId: retryJob.workspaceId,
            executionId: retryJob.id,
            supabase: this.supabase,
            toolRegistry: this.toolRegistry,
            whatsappWorkerUrl: this.whatsappWorkerUrl,
            workerSecret: this.workerSecret,
          })
          .catch((err) => {
            console.error(`[AutomationScheduler] Erreur relance exécution ${retryJob.id}:`, err);
          });
      }

      // 2. Process wait reminders
      for (const reminder of waitReminders) {
        if (reminder.expectedContactPhone && reminder.expectedReplyJid) {
          // Send reminder via WhatsApp worker
          try {
            await fetch(`${this.whatsappWorkerUrl}/api/sessions/${reminder.workspaceId}/send`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                toPhone: reminder.expectedContactPhone,
                text: 'Bonjour, ceci est un rappel concernant notre échange précédent.',
              }),
            });

            await this.supabase.from('automation_execution_events').insert({
              workspace_id: reminder.workspaceId,
              execution_id: reminder.executionId,
              event_type: 'reminder_sent',
              actor_role: reminder.expectedContactRole || 'client',
              summary: `Rappel #${reminder.reminderCount} envoyé à ${reminder.expectedContactPhone}`,
            });
          } catch (remErr) {
            console.warn('[AutomationScheduler] Échec envoi message rappel:', remErr);
          }
        }
      }

      // 3. Process wait expirations
      for (const exp of waitExpirations) {
        await this.supabase.rpc('worker_transition_execution', {
          p_workspace_id: exp.workspaceId,
          p_execution_id: exp.executionId,
          p_next_status: 'expired',
          p_state_patch: {
            errorMessage: 'Délai d’attente dépassé sans réponse',
            currentStepSummary: 'Expiré (délai dépassé)',
          },
          p_event: {
            eventType: 'wait_timeout_expired',
            actorRole: exp.expectedContactRole || 'system',
            summary: `Le délai d'attente pour ${exp.expectedContactRole} est expiré`,
          },
          p_worker_secret: this.workerSecret,
        });
      }

      // 4. Process due scheduled processes (cron / interval)
      for (const proc of scheduledProcesses) {
        const { data: execData, error: execErr } = await this.supabase.rpc('worker_create_automation_execution', {
          p_workspace_id: proc.workspaceId,
          p_process_id: proc.id,
          p_agent_id: proc.agentId || null,
          p_trigger_type: proc.triggerType || 'cron',
          p_trigger_payload: {
            scheduledAt: new Date().toISOString(),
            cronExpression: proc.cronExpression,
          },
          p_initial_context: {
            triggeredBySchedule: true,
          },
          p_worker_secret: this.workerSecret,
        });

        if (!execErr && execData && (execData as any).ok) {
          const newExec = (execData as any).execution;
          this.orchestrator
            .executeRun({
              workspaceId: proc.workspaceId,
              executionId: newExec.id,
              supabase: this.supabase,
              toolRegistry: this.toolRegistry,
              whatsappWorkerUrl: this.whatsappWorkerUrl,
              workerSecret: this.workerSecret,
            })
            .catch((err) => {
              console.error(`[AutomationScheduler] Erreur exécution cron démarrée ${newExec.id}:`, err);
            });
        }
      }

      return {
        retriesClaimed: retries.length,
        remindersSent: waitReminders.length,
        expirationsHandled: waitExpirations.length,
        schedulesStarted: scheduledProcesses.length,
      };
    } finally {
      this.isSweeping = false;
    }
  }
}
