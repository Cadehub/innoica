// ====================================================================
// INNOICA WhatsApp Agents v2.2 — Universal Automation Engine
// Event Router: Multi-Actor Correlation, Ambiguity Resolution & Fallthrough
// ====================================================================

import type { createWorkerSupabaseClient } from '@innoica/database';
import type { RouteEventAction, InterlocutorRole } from '@innoica/shared';
import type { UniversalAutomationOrchestrator } from './orchestrator-engine.js';
import type { ToolRegistry } from './tool-registry.js';

type SupabaseClient = ReturnType<typeof createWorkerSupabaseClient>;

export interface RouteInboundMessageInput {
  workspaceId: string;
  agentId?: string;
  contactPhoneNumber: string;
  contactName?: string;
  messageText: string;
  waMessageId?: string;
  quotedWaMessageId?: string;
  messageType?: string;
}

export interface RouteInboundMessageResult {
  action: RouteEventAction;
  matched: boolean;
  executionId?: string;
  processId?: string;
  waitId?: string;
  reason?: string;
  ambiguityDetected?: boolean;
}

export class AutomationEventRouter {
  constructor(
    private supabase: SupabaseClient,
    private orchestrator: UniversalAutomationOrchestrator,
    private toolRegistry: ToolRegistry,
    private whatsappWorkerUrl: string,
    private workerSecret: string
  ) {}

  public async routeInboundEvent(input: RouteInboundMessageInput): Promise<RouteInboundMessageResult> {
    const { workspaceId, agentId, contactPhoneNumber, messageText, waMessageId, quotedWaMessageId } = input;
    const normPhone = contactPhoneNumber.replace(/[^0-9]/g, '');

    // 1. Search for active wait contexts expecting this message
    const { data: waitData, error: waitErr } = await this.supabase.rpc('worker_find_matching_waits', {
      p_workspace_id: workspaceId,
      p_contact_phone: normPhone,
      p_quoted_wa_message_id: quotedWaMessageId || null,
      p_worker_secret: this.workerSecret,
    });

    if (waitErr) {
      console.error('[AutomationEventRouter] Erreur recherche attentes actives:', waitErr);
    }

    const matches = (waitData as any)?.matches || [];

    // Case 1: Exactly ONE matching wait context
    if (matches.length === 1) {
      const match = matches[0];
      const wait = match.wait;
      const execution = match.execution;

      // Resolve wait context as matched
      const { data: resData, error: resErr } = await this.supabase.rpc('worker_resolve_wait_context', {
        p_workspace_id: workspaceId,
        p_wait_id: wait.id,
        p_status: 'matched',
        p_matched_payload: {
          text: messageText,
          senderPhone: normPhone,
          waMessageId,
          receivedAt: new Date().toISOString(),
        },
        p_resolution_note: 'Message corrélé avec succès au contexte d’attente',
        p_worker_secret: this.workerSecret,
      });

      if (resErr) {
        console.error('[AutomationEventRouter] Échec de résolution du wait context:', resErr);
      }

      // Record event in timeline
      await this.supabase.from('automation_execution_events').insert({
        workspace_id: workspaceId,
        execution_id: execution.id,
        event_type: 'event_correlated',
        actor_role: wait.expected_contact_role || 'client',
        summary: `Réponse reçue de ${normPhone} (${wait.expected_contact_role})`,
        payload: {
          waitId: wait.id,
          text: messageText,
          waMessageId,
        },
      });

      // Resume execution in background
      this.orchestrator
        .executeRun({
          workspaceId,
          executionId: execution.id,
          supabase: this.supabase,
          toolRegistry: this.toolRegistry,
          whatsappWorkerUrl: this.whatsappWorkerUrl,
          workerSecret: this.workerSecret,
        })
        .catch((err) => {
          console.error(`[AutomationEventRouter] Erreur lors de la reprise de l'exécution ${execution.id}:`, err);
        });

      return {
        action: 'resumed_execution',
        matched: true,
        executionId: execution.id,
        processId: execution.process_id,
        waitId: wait.id,
        reason: `Message corrélé à l’attente active de l’exécution ${execution.id}`,
      };
    }

    // Case 2: Multiple matching wait contexts -> Ambiguity detected!
    if (matches.length > 1) {
      console.warn(`[AutomationEventRouter] Ambiguïté détectée: ${matches.length} contextes d’attente actifs pour ${normPhone}`);

      // Do NOT guess. Create human review or alert
      const firstExec = matches[0].execution;
      await this.supabase.from('automation_execution_events').insert({
        workspace_id: workspaceId,
        execution_id: firstExec.id,
        event_type: 'ambiguity_detected',
        actor_role: 'system',
        summary: `Ambiguïté : ${matches.length} processus en attente pour le numéro ${normPhone}`,
        payload: {
          matchingExecutions: matches.map((m: any) => m.execution?.id),
          incomingMessage: messageText,
        },
      });

      return {
        action: 'clarification_requested',
        matched: true,
        ambiguityDetected: true,
        candidateCount: matches.length,
        reason: 'Ambiguïté de corrélation multi-acteurs : escalade sans devinette.',
      } as any;
    }

    // Case 3: No matching wait context -> Check if an inbound message process should trigger
    const { data: processes, error: procErr } = await this.supabase
      .from('automation_processes')
      .select('*')
      .eq('workspace_id', workspaceId)
      .eq('status', 'ready')
      .eq('trigger_type', 'inbound_message');

    if (!procErr && processes && processes.length > 0) {
      // Find matching process by keyword or default
      const matchedProc = processes.find((p: any) => {
        const spec = p.spec || {};
        const keywords: string[] = spec.trigger?.keywords || [];
        if (keywords.length === 0) return false;
        const lowerMsg = messageText.toLowerCase();
        return keywords.some((kw: string) => lowerMsg.includes(kw.toLowerCase()));
      });

      if (matchedProc) {
        // Create execution
        const { data: execData, error: execErr } = await this.supabase.rpc('worker_create_automation_execution', {
          p_workspace_id: workspaceId,
          p_process_id: matchedProc.id,
          p_agent_id: agentId || matchedProc.agent_id || null,
          p_trigger_type: 'inbound_message',
          p_trigger_payload: {
            text: messageText,
            phone: normPhone,
            waMessageId,
          },
          p_initial_context: {
            incomingMessage: messageText,
            senderPhone: normPhone,
          },
          p_worker_secret: this.workerSecret,
        });

        if (!execErr && execData && (execData as any).ok) {
          const newExec = (execData as any).execution;

          // Run immediately
          this.orchestrator
            .executeRun({
              workspaceId,
              executionId: newExec.id,
              supabase: this.supabase,
              toolRegistry: this.toolRegistry,
              whatsappWorkerUrl: this.whatsappWorkerUrl,
              workerSecret: this.workerSecret,
            })
            .catch((err) => {
              console.error(`[AutomationEventRouter] Erreur exécution démarrée ${newExec.id}:`, err);
            });

          return {
            action: 'triggered_execution',
            matched: true,
            executionId: newExec.id,
            processId: matchedProc.id,
            reason: `Processus '${matchedProc.name}' déclenché par message entrant`,
          };
        }
      }
    }

    // Case 4: No automation matched -> Pass through to normal conversational AI without muting
    return {
      action: 'pass_to_ai',
      matched: false,
      reason: 'Aucune attente ni processus d’automatisation ne correspond. Transmission à l’IA conversationnelle normale.',
    };
  }
}
