import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  EXECUTION_STATUSES,
  TERMINAL_EXECUTION_STATUSES,
  ALLOWED_EXECUTION_TRANSITIONS,
  INTERLOCUTOR_ROLES,
  PENDING_WAIT_STATUSES,
  AUTOMATION_APPROVAL_STATUSES,
  ACTION_LEDGER_STATUSES,
  isTerminalExecutionStatus,
  isValidExecutionTransition,
  isSafeToolName,
  processDefinitionSpecSchema,
  pendingWaitContextSchema,
  toolDefinitionMetadataSchema,
  reactStepDecisionSchema,
  automationApprovalSchema,
  internalTaskSchema,
  executionEventSchema,
  actionLedgerEntrySchema,
  naturalLanguageInterpretRequestSchema,
  naturalLanguageInterpretResponseSchema,
  routeEventRequestSchema,
  routeEventResponseSchema,
} from '../index.js';

const WS_ID = '11111111-1111-4111-8111-111111111111';
const EXEC_ID = '22222222-2222-4222-8222-222222222222';
const CONTACT_ID = '33333333-3333-4333-8333-333333333333';
const USER_ID = '44444444-4444-4444-8444-444444444444';
const RECORD_ID = '55555555-5555-4555-8555-555555555555';

const validProcessSpec = {
  name: 'Reapprovisionnement fournisseur',
  summary: 'Verifier le stock et contacter le fournisseur si produit indisponible',
  intent: 'Gerer une rupture de stock en sollicitant le fournisseur puis en informant le client',
  trigger: {
    type: 'inbound_message' as const,
    filterRoles: ['client' as const],
    keywords: ['disponible', 'stock'],
  },
  actors: [
    { role: 'client' as const, description: 'Client qui demande la disponibilite', required: true },
    { role: 'fournisseur' as const, description: 'Fournisseur principal du produit', required: true },
  ],
  conditions: [
    { id: 'cond_out_of_stock', description: 'Produit en rupture de stock', targetRole: 'client' as const },
  ],
  allowedTools: ['query_products', 'send_whatsapp_message', 'create_wait_context'],
  sensitiveActions: ['update_order_status'],
  timeouts: {
    defaultWaitMinutes: 120,
    reminderMinutes: 30,
    maxReminders: 2,
    maxRetries: 3,
    retryBackoffSeconds: 60,
  },
  instructions: 'Verifier le catalogue, contacter le fournisseur si stock egal a 0, attendre sa reponse puis repondre au client.',
  successCriteria: ['Le client a recu une reponse confirmee'],
};

describe('Universal Automation Engine Shared Contracts', () => {
  describe('Execution Lifecycle & State Transitions', () => {
    it('defines exactly the 11 execution statuses and 4 terminal statuses', () => {
      expect(EXECUTION_STATUSES).toEqual([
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
        'expired',
      ]);
      expect(EXECUTION_STATUSES).toHaveLength(11);
      expect(TERMINAL_EXECUTION_STATUSES).toEqual(['completed', 'failed', 'cancelled', 'expired']);
      for (const terminal of TERMINAL_EXECUTION_STATUSES) {
        expect(isTerminalExecutionStatus(terminal)).toBe(true);
        expect(ALLOWED_EXECUTION_TRANSITIONS[terminal]).toEqual([]);
      }
      expect(isTerminalExecutionStatus('running')).toBe(false);
    });

    it('validates allowed transitions and rejects invalid transitions', () => {
      expect(isValidExecutionTransition('draft', 'ready')).toBe(true);
      expect(isValidExecutionTransition('ready', 'running')).toBe(true);
      expect(isValidExecutionTransition('running', 'waiting_event')).toBe(true);
      expect(isValidExecutionTransition('waiting_event', 'running')).toBe(true);
      expect(isValidExecutionTransition('running', 'waiting_human')).toBe(true);
      expect(isValidExecutionTransition('waiting_human', 'running')).toBe(true);
      expect(isValidExecutionTransition('running', 'retrying')).toBe(true);
      expect(isValidExecutionTransition('retrying', 'running')).toBe(true);
      expect(isValidExecutionTransition('running', 'completed')).toBe(true);

      expect(isValidExecutionTransition('completed', 'running')).toBe(false);
      expect(isValidExecutionTransition('draft', 'completed')).toBe(false);
      expect(isValidExecutionTransition('expired', 'ready')).toBe(false);
      expect(isValidExecutionTransition('failed', 'retrying')).toBe(false);
      expect(isValidExecutionTransition('bogus' as unknown as (typeof EXECUTION_STATUSES)[number], 'running')).toBe(false);
    });
  });

  describe('Interlocutor Roles & Reconciled Status Tuples', () => {
    it('defines exact 5 interlocutor roles and reconciled domain statuses', () => {
      expect(INTERLOCUTOR_ROLES).toEqual([
        'client',
        'fournisseur',
        'responsable',
        'collaborateur',
        'transporteur',
      ]);
      expect(PENDING_WAIT_STATUSES).toEqual(['active', 'matched', 'expired', 'cancelled']);
      expect(AUTOMATION_APPROVAL_STATUSES).toEqual(['pending', 'approved', 'rejected', 'expired']);
      expect(ACTION_LEDGER_STATUSES).toEqual(['pending', 'confirmed', 'failed']);
    });
  });

  describe('ProcessDefinitionSpec Schema', () => {
    it('accepts valid inbound_message, cron, interval, and manual process specs', () => {
      expect(processDefinitionSpecSchema.safeParse(validProcessSpec).success).toBe(true);

      expect(
        processDefinitionSpecSchema.safeParse({
          ...validProcessSpec,
          trigger: { type: 'cron', cronExpression: '0 9 * * 1-5' },
        }).success
      ).toBe(true);

      expect(
        processDefinitionSpecSchema.safeParse({
          ...validProcessSpec,
          trigger: { type: 'interval', intervalSeconds: 300 },
        }).success
      ).toBe(true);

      expect(
        processDefinitionSpecSchema.safeParse({
          ...validProcessSpec,
          trigger: { type: 'manual' },
        }).success
      ).toBe(true);
    });

    it('rejects cron without cronExpression, malformed cron, and interval without intervalSeconds', () => {
      expect(
        processDefinitionSpecSchema.safeParse({
          ...validProcessSpec,
          trigger: { type: 'cron' },
        }).success
      ).toBe(false);

      expect(
        processDefinitionSpecSchema.safeParse({
          ...validProcessSpec,
          trigger: { type: 'cron', cronExpression: '* *' },
        }).success
      ).toBe(false);

      expect(
        processDefinitionSpecSchema.safeParse({
          ...validProcessSpec,
          trigger: { type: 'interval' },
        }).success
      ).toBe(false);

      // Tightened cronExpressionRegex & reminderMinutes < defaultWaitMinutes
      for (const badCron of [
        '99 99 99 99 99',
        'not a valid cron expr',
        '0\t9\t*\t*\t*',
        '0 9 * *\n*',
        '0 24 * * *',
        '0 0 0 0 0',
      ]) {
        expect(
          processDefinitionSpecSchema.safeParse({
            ...validProcessSpec,
            trigger: { type: 'cron', cronExpression: badCron },
          }).success
        ).toBe(false);
      }

      for (const goodCron of ['0 9 * * 1-5', '*/5 * * * *', '0,30 8-18 * 1-12 0,6']) {
        expect(
          processDefinitionSpecSchema.safeParse({
            ...validProcessSpec,
            trigger: { type: 'cron', cronExpression: goodCron },
          }).success
        ).toBe(true);
      }

      expect(
        processDefinitionSpecSchema.safeParse({
          ...validProcessSpec,
          timeouts: {
            ...validProcessSpec.timeouts,
            defaultWaitMinutes: 30,
            reminderMinutes: 30,
          },
        }).success
      ).toBe(false);

      expect(
        processDefinitionSpecSchema.safeParse({
          ...validProcessSpec,
          metadata: { nested: { rawSql: 'DROP TABLE users' } },
        }).success
      ).toBe(false);
    });

    it('rejects forbidden tool names, token patterns, and unknown roles', () => {
      expect(isSafeToolName('query_products')).toBe(true);
      expect(isSafeToolName('raw_sql')).toBe(false);
      expect(isSafeToolName('exec_sql')).toBe(false);
      expect(isSafeToolName('eval')).toBe(false);
      expect(isSafeToolName('sql_exec')).toBe(false);
      expect(isSafeToolName('eval_js')).toBe(false);
      expect(isSafeToolName('bash_exec')).toBe(false);
      expect(isSafeToolName('run_script')).toBe(false);
      expect(isSafeToolName('my_tool_shell')).toBe(false);

      expect(
        processDefinitionSpecSchema.safeParse({
          ...validProcessSpec,
          allowedTools: ['raw_sql'],
        }).success
      ).toBe(false);

      expect(
        processDefinitionSpecSchema.safeParse({
          ...validProcessSpec,
          sensitiveActions: ['run_code'],
        }).success
      ).toBe(false);

      expect(
        processDefinitionSpecSchema.safeParse({
          ...validProcessSpec,
          actors: [{ role: 'bot', description: 'Invalid role' }],
        }).success
      ).toBe(false);
    });
  });

  describe('PendingWaitContext Schema', () => {
    it('validates active wait context with Z and offset ISO timestamps', () => {
      const res = pendingWaitContextSchema.safeParse({
        id: RECORD_ID,
        workspaceId: WS_ID,
        executionId: EXEC_ID,
        expectedContactId: CONTACT_ID,
        expectedContactPhone: '+237690001122',
        expectedReplyJid: '237690001122@s.whatsapp.net',
        expectedContactRole: 'fournisseur',
        outboundMessageId: 'BAE51234567890',
        correlationId: 'corr-supplier-1',
        expectedResponseType: 'availability',
        expectedCriteria: { productSku: 'SKU-100' },
        status: 'active',
        reminderCount: 0,
        nextReminderAt: '2026-11-21T09:00:00+01:00',
        expiresAt: '2026-11-21T12:00:00Z',
        createdAt: '2026-11-21T08:00:00Z',
      });
      expect(res.success).toBe(true);
    });

    it('rejects invalid status, invalid UUID, or negative reminderCount', () => {
      expect(
        pendingWaitContextSchema.safeParse({
          id: 'not-a-uuid',
          workspaceId: WS_ID,
          executionId: EXEC_ID,
          expectedContactId: null,
          expectedContactPhone: null,
          expectedReplyJid: null,
          expectedContactRole: 'fournisseur',
          outboundMessageId: null,
          correlationId: 'corr-1',
          expectedResponseType: 'text',
          expectedCriteria: {},
          status: 'active',
          reminderCount: -1,
          nextReminderAt: null,
          expiresAt: '2026-11-21T12:00:00Z',
          createdAt: '2026-11-21T08:00:00Z',
        }).success
      ).toBe(false);

      // expiresAt <= createdAt must be rejected
      expect(
        pendingWaitContextSchema.safeParse({
          id: RECORD_ID,
          workspaceId: WS_ID,
          executionId: EXEC_ID,
          expectedContactId: CONTACT_ID,
          expectedContactPhone: null,
          expectedReplyJid: null,
          expectedContactRole: 'fournisseur',
          outboundMessageId: null,
          correlationId: 'corr-1',
          expectedResponseType: 'text',
          expectedCriteria: {},
          status: 'active',
          reminderCount: 0,
          nextReminderAt: null,
          expiresAt: '2026-11-21T08:00:00Z',
          createdAt: '2026-11-21T08:00:00Z',
        }).success
      ).toBe(false);
    });
  });

  describe('ToolDefinitionMetadata & ReActStepDecision Schemas', () => {
    it('validates tool metadata and all 6 ReActStepDecision discriminated union branches', () => {
      expect(
        toolDefinitionMetadataSchema.safeParse({
          name: 'query_products',
          description: 'Recherche securisee dans le catalogue produits',
          category: 'catalog',
          requiresApproval: false,
          isIdempotent: true,
          hasSideEffects: false,
          allowedRoles: ['client', 'fournisseur'],
          inputSchemaDescription: { query: 'string' },
          outputSchemaDescription: { products: 'array' },
        }).success
      ).toBe(true);

      const decisions = [
        {
          type: 'tool_call',
          reasoning: 'Verifier la disponibilite du produit',
          toolName: 'query_products',
          arguments: { query: 'iPhone' },
          idempotencyKey: 'step-1-query-products',
        },
        {
          type: 'wait_for_event',
          reasoning: 'Attendre la reponse du fournisseur',
          expectedContactId: CONTACT_ID,
          expectedContactRole: 'fournisseur',
          correlationId: 'wait-fournisseur-1',
          expectedResponseType: 'quote',
          expectedCriteria: { askPrice: true },
          timeoutMinutes: 60,
          reminderMinutes: 20,
        },
        {
          type: 'request_human_approval',
          reasoning: 'Action sensible financiere demandant validation',
          actionType: 'update_order_status',
          toolName: 'update_order_status',
          title: 'Confirmer annulation commande',
          summary: 'Remboursement et annulation de la commande CMD-001',
          payload: { orderId: RECORD_ID },
          requiredRole: 'responsable',
        },
        {
          type: 'complete',
          reasoning: 'Toutes les conditions de succes sont remplies',
          summary: 'Client informe de la disponibilite et commande mise a jour',
          outputs: { notified: true },
        },
        {
          type: 'fail',
          reasoning: 'Erreur non recuperable apres epuisement des tentatives',
          errorCode: 'DELIVERY_FAILED',
          errorMessage: 'Session WhatsApp deconnectee',
          retryable: false,
        },
        {
          type: 'clarify',
          reasoning: 'Reponse ambigue entre deux references',
          targetRole: 'fournisseur',
          targetContactId: CONTACT_ID,
          question: 'Confirmez-vous le modele 128Go ou 256Go ?',
          ambiguousCandidates: ['128Go', '256Go'],
        },
      ];

      for (const decision of decisions) {
        expect(reactStepDecisionSchema.safeParse(decision).success).toBe(true);
      }
    });

    it('rejects forbidden tool names, forbidden SQL arg keys, or unknown decision types', () => {
      expect(
        reactStepDecisionSchema.safeParse({
          type: 'tool_call',
          reasoning: 'Attempt raw SQL',
          toolName: 'raw_sql',
          arguments: {},
          idempotencyKey: 'bad-key-1',
        }).success
      ).toBe(false);

      expect(
        reactStepDecisionSchema.safeParse({
          type: 'tool_call',
          reasoning: 'Attempt SQL argument injection',
          toolName: 'query_products',
          arguments: { rawSql: 'SELECT * FROM users' },
          idempotencyKey: 'bad-key-2',
        }).success
      ).toBe(false);

      expect(
        reactStepDecisionSchema.safeParse({
          type: 'execute_free_text',
          reasoning: 'Unsupported branch',
        }).success
      ).toBe(false);

      // Deep, case-insensitive, array-nested, and prototype forbidden keys
      expect(
        reactStepDecisionSchema.safeParse({
          type: 'tool_call',
          reasoning: 'Nested rawSql injection',
          toolName: 'query_products',
          arguments: { nested: { rawSql: 'DROP TABLE users;' } },
          idempotencyKey: 'bad-key-nested-1',
        }).success
      ).toBe(false);

      expect(
        reactStepDecisionSchema.safeParse({
          type: 'tool_call',
          reasoning: 'Array-nested sql injection',
          toolName: 'query_products',
          arguments: { steps: [{ sql: 'SELECT * FROM ai_credentials;' }] },
          idempotencyKey: 'bad-key-nested-2',
        }).success
      ).toBe(false);

      expect(
        reactStepDecisionSchema.safeParse({
          type: 'tool_call',
          reasoning: 'Uppercase RAW_SQL & Eval_Code',
          toolName: 'query_products',
          arguments: { RAW_SQL: 'SELECT 1', Eval_Code: 'process.exit()' },
          idempotencyKey: 'bad-key-upper-1',
        }).success
      ).toBe(false);

      expect(
        reactStepDecisionSchema.safeParse({
          type: 'tool_call',
          reasoning: 'Prototype pollution via JSON.parse __proto__',
          toolName: 'query_products',
          arguments: JSON.parse('{"__proto__":{"polluted":true}}'),
          idempotencyKey: 'bad-key-proto-1',
        }).success
      ).toBe(false);

      expect(
        reactStepDecisionSchema.safeParse({
          type: 'request_human_approval',
          reasoning: 'Approval payload with forbidden key',
          actionType: 'update_order_status',
          toolName: 'update_order_status',
          title: 'Bad approval',
          summary: 'Contains forbidden SQL key',
          payload: { nested: { SQL_QUERY: 'DELETE FROM store_orders' } },
        }).success
      ).toBe(false);

      expect(
        reactStepDecisionSchema.safeParse({
          type: 'wait_for_event',
          reasoning: 'Wait criteria with forbidden key',
          expectedContactId: CONTACT_ID,
          expectedContactRole: 'fournisseur',
          correlationId: 'wait-1',
          expectedResponseType: 'text',
          expectedCriteria: { script: 'alert(1)' },
          timeoutMinutes: 60,
        }).success
      ).toBe(false);

      expect(
        reactStepDecisionSchema.safeParse({
          type: 'complete',
          reasoning: 'Complete outputs with forbidden key',
          summary: 'Done',
          outputs: { nested: { bash: 'rm -rf /' } },
        }).success
      ).toBe(false);

      // Cycle-safe handling on circular safe object
      const circularSafe: Record<string, unknown> = { ok: true };
      circularSafe.self = circularSafe;
      expect(
        reactStepDecisionSchema.safeParse({
          type: 'tool_call',
          reasoning: 'Circular safe object should not stack overflow',
          toolName: 'query_products',
          arguments: circularSafe,
          idempotencyKey: 'cycle-safe-1',
        }).success
      ).toBe(true);

      // Unanchored wait_for_event and reminderMinutes >= timeoutMinutes
      expect(
        reactStepDecisionSchema.safeParse({
          type: 'wait_for_event',
          reasoning: 'Unanchored wait',
          expectedContactId: null,
          expectedContactPhone: null,
          expectedReplyJid: null,
          outboundMessageId: null,
          expectedContactRole: 'fournisseur',
          correlationId: 'wait-unanchored',
          expectedResponseType: 'text',
          expectedCriteria: {},
          timeoutMinutes: 60,
        }).success
      ).toBe(false);

      expect(
        reactStepDecisionSchema.safeParse({
          type: 'wait_for_event',
          reasoning: 'Reminder >= timeout',
          expectedContactId: CONTACT_ID,
          expectedContactRole: 'fournisseur',
          correlationId: 'wait-bad-reminder',
          expectedResponseType: 'text',
          expectedCriteria: {},
          timeoutMinutes: 30,
          reminderMinutes: 30,
        }).success
      ).toBe(false);

      expect(
        reactStepDecisionSchema.safeParse({
          type: 'wait_for_event',
          reasoning: 'Anchored via outboundMessageId only',
          outboundMessageId: 'BAE5123',
          expectedContactRole: 'fournisseur',
          correlationId: 'wait-outbound-anchor',
          expectedResponseType: 'text',
          expectedCriteria: {},
          timeoutMinutes: 60,
          reminderMinutes: 15,
        }).success
      ).toBe(true);
    });
  });

  describe('Approvals, Internal Tasks, Events & Action Ledger', () => {
    it('validates AutomationApproval, InternalTask, ExecutionEvent, and ActionLedgerEntry', () => {
      expect(
        automationApprovalSchema.safeParse({
          id: RECORD_ID,
          workspaceId: WS_ID,
          executionId: EXEC_ID,
          actionType: 'update_order_status',
          toolName: 'update_order_status',
          title: 'Validation annulation',
          summary: 'Annuler commande client suite rupture fournisseur',
          payload: { orderId: RECORD_ID },
          idempotencyKey: 'idem-approval-1',
          status: 'pending',
          requestedByExecution: EXEC_ID,
          requestedByRole: 'system',
          decidedBy: null,
          decisionComment: null,
          decidedAt: null,
          expiresAt: '2026-11-22T08:00:00Z',
          createdAt: '2026-11-21T08:00:00Z',
          updatedAt: '2026-11-21T08:00:00Z',
        }).success
      ).toBe(true);

      expect(
        internalTaskSchema.safeParse({
          id: RECORD_ID,
          workspaceId: WS_ID,
          executionId: EXEC_ID,
          assignedContactId: CONTACT_ID,
          assignedUserId: USER_ID,
          assigneeRole: 'collaborateur',
          title: 'Preparer le colis client',
          description: 'Verifier emballage et bon de livraison',
          priority: 'high',
          status: 'pending',
          dueAt: '2026-11-21T16:00:00Z',
          completedAt: null,
          metadata: { orderNumber: 'CMD-20261121-0001' },
          createdAt: '2026-11-21T08:00:00Z',
          updatedAt: '2026-11-21T08:00:00Z',
        }).success
      ).toBe(true);

      expect(
        executionEventSchema.safeParse({
          id: RECORD_ID,
          workspaceId: WS_ID,
          executionId: EXEC_ID,
          eventType: 'status_changed',
          actorRole: 'system',
          fromStatus: 'running',
          toStatus: 'waiting_event',
          summary: 'En attente de reponse du fournisseur',
          payload: { correlationId: 'corr-1' },
          createdAt: '2026-11-21T08:00:00Z',
        }).success
      ).toBe(true);

      expect(
        actionLedgerEntrySchema.safeParse({
          id: RECORD_ID,
          workspaceId: WS_ID,
          executionId: EXEC_ID,
          idempotencyKey: 'send-wa-msg-1',
          actionType: 'send_whatsapp_message',
          status: 'confirmed',
          requestPayload: { phone: '+237690001122' },
          responsePayload: { messageId: 'BAE5999' },
          externalMessageId: 'BAE5999',
          errorMessage: null,
          attemptCount: 1,
          claimedAt: '2026-11-21T08:00:00Z',
          confirmedAt: '2026-11-21T08:00:02Z',
        }).success
      ).toBe(true);
    });

    it('rejects invalid ledger status, unsafe actionType, forbidden requestPayload, or empty idempotencyKey', () => {
      expect(
        actionLedgerEntrySchema.safeParse({
          id: RECORD_ID,
          workspaceId: WS_ID,
          executionId: EXEC_ID,
          idempotencyKey: '',
          actionType: 'send_whatsapp_message',
          status: 'succeeded',
          requestPayload: {},
          responsePayload: null,
          externalMessageId: null,
          errorMessage: null,
          attemptCount: 1,
          claimedAt: '2026-11-21T08:00:00Z',
          confirmedAt: null,
        }).success
      ).toBe(false);

      expect(
        actionLedgerEntrySchema.safeParse({
          id: RECORD_ID,
          workspaceId: WS_ID,
          executionId: EXEC_ID,
          idempotencyKey: 'idem-unsafe-1',
          actionType: 'raw_sql',
          status: 'pending',
          requestPayload: {},
          responsePayload: null,
          externalMessageId: null,
          errorMessage: null,
          attemptCount: 1,
          claimedAt: '2026-11-21T08:00:00Z',
          confirmedAt: null,
        }).success
      ).toBe(false);

      expect(
        actionLedgerEntrySchema.safeParse({
          id: RECORD_ID,
          workspaceId: WS_ID,
          executionId: EXEC_ID,
          idempotencyKey: 'idem-unsafe-2',
          actionType: 'send_whatsapp_message',
          status: 'pending',
          requestPayload: { nested: { rawSql: 'SELECT 1' } },
          responsePayload: null,
          externalMessageId: null,
          errorMessage: null,
          attemptCount: 1,
          claimedAt: '2026-11-21T08:00:00Z',
          confirmedAt: null,
        }).success
      ).toBe(false);

      expect(
        automationApprovalSchema.safeParse({
          id: RECORD_ID,
          workspaceId: WS_ID,
          executionId: EXEC_ID,
          actionType: 'raw_sql; DROP TABLE users;--',
          toolName: 'update_order_status',
          title: 'Validation annulation',
          summary: 'ActionType invalide',
          payload: {},
          status: 'pending',
          requestedByExecution: EXEC_ID,
          decidedBy: null,
          decisionComment: null,
          decidedAt: null,
          expiresAt: null,
          createdAt: '2026-11-21T08:00:00Z',
          updatedAt: '2026-11-21T08:00:00Z',
        }).success
      ).toBe(false);
    });
  });

  describe('NL Interpret & RouteEvent Contracts', () => {
    it('validates NaturalLanguageInterpretRequest and status invariants on Response', () => {
      expect(
        naturalLanguageInterpretRequestSchema.safeParse({
          workspaceId: WS_ID,
          prompt: 'Quand un client demande un produit en rupture, contacter le fournisseur.',
          language: 'fr',
        }).success
      ).toBe(true);

      expect(
        naturalLanguageInterpretRequestSchema.safeParse({
          workspaceId: WS_ID,
          prompt: 'abc',
        }).success
      ).toBe(false);

      expect(
        naturalLanguageInterpretResponseSchema.safeParse({
          status: 'ready',
          spec: validProcessSpec,
          clarificationQuestions: [],
          missingFields: [],
          warnings: [],
        }).success
      ).toBe(true);

      expect(
        naturalLanguageInterpretResponseSchema.safeParse({
          status: 'ready',
          spec: null,
          clarificationQuestions: [],
          missingFields: [],
          warnings: [],
        }).success
      ).toBe(false);

      expect(
        naturalLanguageInterpretResponseSchema.safeParse({
          status: 'needs_clarification',
          spec: null,
          clarificationQuestions: ['Quel delai maximal d attente souhaitez-vous ?'],
          missingFields: ['timeouts.defaultWaitMinutes'],
          warnings: [],
        }).success
      ).toBe(true);

      expect(
        naturalLanguageInterpretResponseSchema.safeParse({
          status: 'needs_clarification',
          spec: null,
          clarificationQuestions: [],
          missingFields: [],
          warnings: [],
        }).success
      ).toBe(false);

      expect(
        naturalLanguageInterpretResponseSchema.safeParse({
          status: 'rejected',
          spec: null,
          clarificationQuestions: [],
          missingFields: [],
          warnings: [],
          rejectionReason: 'Requete SQL arbitraire non autorisee',
        }).success
      ).toBe(true);
    });

    it('validates RouteEventRequest and RouteEventResponse', () => {
      expect(
        routeEventRequestSchema.safeParse({
          workspaceId: WS_ID,
          agentId: RECORD_ID,
          conversationId: EXEC_ID,
          contactId: CONTACT_ID,
          contactPhoneNumber: '+237690001122',
          replyJid: '237690001122@s.whatsapp.net',
          messageId: USER_ID,
          waMessageId: 'BAE5123',
          quotedWaMessageId: 'BAE5000',
          messageType: 'text',
          content: 'Oui disponible demain a 15000 FCFA',
          controlMode: 'ai_active',
        }).success
      ).toBe(true);

      expect(
        routeEventResponseSchema.safeParse({
          handled: true,
          action: 'resumed_execution',
          executionId: EXEC_ID,
          waitContextId: RECORD_ID,
        }).success
      ).toBe(true);
    });
  });

  describe('Client-Safety Guarantee', () => {
    it('contains zero node:* imports in client-safe shared entry files', () => {
      const sharedSrc = path.resolve(__dirname, '..');
      const clientSafeFiles = [
        path.join(sharedSrc, 'index.ts'),
        path.join(sharedSrc, 'types/index.ts'),
        path.join(sharedSrc, 'types/automation-engine.ts'),
        path.join(sharedSrc, 'schemas/index.ts'),
        path.join(sharedSrc, 'schemas/automation-engine.ts'),
      ];

      for (const file of clientSafeFiles) {
        const content = fs.readFileSync(file, 'utf8');
        expect(content).not.toMatch(/from\s+['"]node:/);
        expect(content).not.toMatch(/require\s*\(\s*['"]node:/);
      }
    });
  });
});
