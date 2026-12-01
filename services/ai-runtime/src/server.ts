// ====================================================================
// INNOICA WhatsApp Agents v2.2 — AI Runtime Fastify Server
// ====================================================================

import Fastify, { FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import { createWorkerSupabaseClient } from '@innoica/database';
import { AIOrchestrator } from './orchestrator.js';
import { testProviderKey } from './adapters/index.js';
import type { AIProvider } from '@innoica/shared';
import {
  ToolRegistry,
  AutomationInterpreter,
  UniversalAutomationOrchestrator,
  AutomationEventRouter,
  AutomationScheduler,
} from './engine/index.js';

export interface AIRuntimeServerOptions {
  whatsappWorkerUrl?: string;
  workerSecret?: string;
  toolRegistry?: ToolRegistry;
  interpreter?: AutomationInterpreter;
  universalOrchestrator?: UniversalAutomationOrchestrator;
  eventRouter?: AutomationEventRouter;
  scheduler?: AutomationScheduler;
}


export function createAIRuntimeServer(
  orchestrator: AIOrchestrator,
  options?: AIRuntimeServerOptions
): FastifyInstance {
  const app = Fastify({
    logger: true,
  });

  app.register(cors, { origin: '*' });

  // Health check
  app.get('/health', async () => {
    return { status: 'healthy', service: 'innoica-ai-runtime', timestamp: new Date().toISOString() };
  });

  // 1. Endpoint de génération de réponse IA conversationnelle classique
  app.post<{
    Body: {
      agentId: string;
      conversationId: string;
      contactPhoneNumber: string;
      replyJid?: string;
      incomingMessage: string;
      rawIncomingMessage?: string;
      incomingMessageType?: 'text' | 'audio' | 'image' | 'document';
      voiceContext?: Record<string, unknown>;
      imageContext?: {
        mimeType: string;
        base64Data?: string;
        caption?: string;
        isCorrupted?: boolean;
      };
      documentContext?: {
        fileName: string;
        mimeType: string;
        fileSizeBytes?: number;
        format?: string;
        extractedText?: string;
        summary?: string;
        isStandalone?: boolean;
      };
      idempotencyKey?: string;
      quotedMessageId?: string;
      participantJid?: string;
      mentions?: string[];
      isGroup?: boolean;
    };
  }>('/api/generate-response', async (request, reply) => {
    const {
      agentId,
      conversationId,
      contactPhoneNumber,
      replyJid,
      incomingMessage,
      rawIncomingMessage,
      incomingMessageType,
      voiceContext,
      imageContext,
      documentContext,
      idempotencyKey,
      quotedMessageId,
      participantJid,
      mentions,
      isGroup,
    } = request.body;

    const isAudio = incomingMessageType === 'audio';
    const isImage = incomingMessageType === 'image';
    const isDoc = incomingMessageType === 'document';
    if (!agentId || !conversationId || !contactPhoneNumber || (!incomingMessage && !isAudio && !isImage && !isDoc)) {
      return reply.status(400).send({
        error: 'Champs obligatoires manquants (agentId, conversationId, contactPhoneNumber, incomingMessage)',
      });
    }

    try {
      const result = await orchestrator.generateAndSendResponse({
        agentId,
        conversationId,
        contactPhoneNumber,
        replyJid,
        incomingMessage: incomingMessage || '',
        ...(rawIncomingMessage !== undefined ? { rawIncomingMessage } : {}),
        ...(incomingMessageType ? { incomingMessageType } : {}),
        ...(voiceContext !== undefined ? { voiceContext: voiceContext as any } : {}),
        ...(imageContext !== undefined ? { imageContext: imageContext as any } : {}),
        ...(documentContext !== undefined ? { documentContext: documentContext as any } : {}),
        ...(idempotencyKey !== undefined ? { idempotencyKey } : {}),
        ...(quotedMessageId !== undefined ? { quotedMessageId } : {}),
        ...(participantJid !== undefined ? { participantJid } : {}),
        ...(mentions !== undefined ? { mentions } : {}),
        ...(isGroup !== undefined ? { isGroup } : {}),
      });

      return reply.send(result);
    } catch (err: any) {
      request.log.error(err, `Erreur génération réponse agent ${agentId}`);
      return reply.status(500).send({
        success: false,
        error: err.message || 'Erreur interne AI Runtime',
      });
    }
  });

  // 2. Endpoint de test de clé API BYOK
  app.post<{
    Body: {
      provider: AIProvider;
      apiKey: string;
    };
  }>('/api/test-provider-key', async (request, reply) => {
    const { provider, apiKey } = request.body;

    if (!provider || !apiKey) {
      return reply.status(400).send({ error: 'Fournisseur et clé API requis' });
    }

    const testResult = await testProviderKey(provider, apiKey);
    return reply.send(testResult);
  });

  // ====================================================================
  // UNIVERSAL AUTOMATION ENGINE V2 ENDPOINTS
  // ====================================================================

  const whatsappWorkerUrl = options?.whatsappWorkerUrl || process.env.WHATSAPP_WORKER_URL || 'http://localhost:4001';
  const workerSecret = options?.workerSecret || process.env.WORKER_INTERNAL_SECRET || '';

  let supabase: any;
  try {
    supabase = createWorkerSupabaseClient();
  } catch {
    supabase = null;
  }

  const toolRegistry = options?.toolRegistry || new ToolRegistry();
  const interpreter = options?.interpreter || new AutomationInterpreter();
  const universalOrchestrator = options?.universalOrchestrator || new UniversalAutomationOrchestrator();
  const eventRouter =
    options?.eventRouter ||
    (supabase
      ? new AutomationEventRouter(supabase, universalOrchestrator, toolRegistry, whatsappWorkerUrl, workerSecret)
      : null);
  const scheduler =
    options?.scheduler ||
    (supabase
      ? new AutomationScheduler(supabase, universalOrchestrator, toolRegistry, whatsappWorkerUrl, workerSecret)
      : null);

  // 3. Compiler un prompt en langage naturel en spécification de processus

  app.post<{
    Body: {
      prompt: string;
      workspaceId?: string;
    };
  }>('/api/engine/compile', async (request, reply) => {
    const { prompt } = request.body;
    if (!prompt) {
      return reply.status(400).send({ error: 'Prompt requis' });
    }

    try {
      const result = await interpreter.interpretPrompt({
        prompt,
        toolRegistry,
      });
      return reply.send(result);
    } catch (err: any) {
      request.log.error(err, 'Erreur compilation prompt automatisation');
      return reply.status(500).send({ error: err.message || 'Erreur de compilation' });
    }
  });

  // 4. Déclencher le routage d’un événement message entrant
  app.post<{
    Body: {
      workspaceId: string;
      agentId?: string;
      contactPhoneNumber: string;
      contactName?: string;
      messageText: string;
      waMessageId?: string;
      quotedWaMessageId?: string;
    };
  }>('/api/engine/route-event', async (request, reply) => {
    if (!eventRouter) {
      return reply.status(503).send({ error: 'Event router non initialisé (Base de données requise)' });
    }

    const { workspaceId, agentId, contactPhoneNumber, contactName, messageText, waMessageId, quotedWaMessageId } =
      request.body;

    if (!workspaceId || !contactPhoneNumber || messageText === undefined) {
      return reply.status(400).send({ error: 'Paramètres workspaceId, contactPhoneNumber et messageText obligatoires' });
    }

    try {
      const result = await eventRouter.routeInboundEvent({
        workspaceId,
        agentId,
        contactPhoneNumber,
        contactName,
        messageText,
        waMessageId,
        quotedWaMessageId,
      });

      return reply.send(result);
    } catch (err: any) {
      request.log.error(err, 'Erreur routage événement moteur');
      return reply.status(500).send({ error: err.message || 'Erreur routage événement' });
    }
  });

  // 5. Exécuter ou reprendre manuellement une exécution
  app.post<{
    Body: {
      workspaceId: string;
      executionId: string;
    };
  }>('/api/engine/executions/run', async (request, reply) => {
    if (!supabase) {
      return reply.status(503).send({ error: 'Client base de données indisponible' });
    }

    const { workspaceId, executionId } = request.body;
    if (!workspaceId || !executionId) {
      return reply.status(400).send({ error: 'workspaceId et executionId requis' });
    }

    try {
      const result = await universalOrchestrator.executeRun({
        workspaceId,
        executionId,
        supabase,
        toolRegistry,
        whatsappWorkerUrl,
        workerSecret,
      });

      return reply.send(result);
    } catch (err: any) {
      request.log.error(err, `Erreur exécution moteur ${executionId}`);
      return reply.status(500).send({ error: err.message || 'Erreur exécution moteur' });
    }
  });

  // 6. Résoudre une approbation humaine
  app.post<{
    Params: { id: string };
    Body: {
      workspaceId: string;
      decision: 'approved' | 'rejected';
      reviewerUserId: string;
      comment?: string;
    };
  }>('/api/engine/approvals/:id/resolve', async (request, reply) => {
    if (!supabase) {
      return reply.status(503).send({ error: 'Client base de données indisponible' });
    }

    const approvalId = request.params.id;
    const { workspaceId, decision, reviewerUserId, comment } = request.body;

    if (!workspaceId || !decision || !reviewerUserId) {
      return reply.status(400).send({ error: 'workspaceId, decision et reviewerUserId obligatoires' });
    }

    try {
      const { data, error } = await supabase.rpc('worker_resolve_approval', {
        p_workspace_id: workspaceId,
        p_approval_id: approvalId,
        p_decision: decision,
        p_reviewer_user_id: reviewerUserId,
        p_comment: comment || null,
        p_worker_secret: workerSecret,
      });

      if (error) {
        return reply.status(400).send({ error: error.message });
      }

      // Resume execution if approved
      const approval = (data as any)?.approval;
      if (decision === 'approved' && approval?.execution_id) {
        universalOrchestrator
          .executeRun({
            workspaceId,
            executionId: approval.execution_id,
            supabase,
            toolRegistry,
            whatsappWorkerUrl,
            workerSecret,
          })
          .catch((rErr) => {
            request.log.error(rErr, `Erreur reprise exécution suite à approbation ${approvalId}`);
          });
      }

      return reply.send({ ok: true, approval });
    } catch (err: any) {
      request.log.error(err, `Erreur résolution approbation ${approvalId}`);
      return reply.status(500).send({ error: err.message || 'Erreur interne approbation' });
    }
  });

  // 7. Déclencher un sweep programmateur (retries, timeouts, cron)
  app.post('/api/engine/sweep', async (request, reply) => {
    if (!scheduler) {
      return reply.status(503).send({ error: 'Scheduler non initialisé' });
    }

    try {
      const results = await scheduler.sweepOnce();
      return reply.send({ ok: true, ...results });
    } catch (err: any) {
      request.log.error(err, 'Erreur sweep programmateur');
      return reply.status(500).send({ error: err.message || 'Erreur sweep' });
    }
  });

  return app;
}


