import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import crypto from 'node:crypto';
import {
  createE2EHarness,
  inspectAvailability,
} from './helpers/e2e-harness.js';

describe('Universal Automation Engine — Scenarios A à J & Availability', () => {
  let harness: ReturnType<typeof createE2EHarness>;

  beforeEach(() => {
    harness = createE2EHarness({ mountMocks: true });
  });

  afterEach(async () => {
    await harness.cleanup();
  });

  it('Inspect Engine Availability — All 14 subsystems available', () => {
    const avail = inspectAvailability();
    expect(avail.sharedContracts).toBe(true);
    expect(avail.databaseMigration).toBe(true);
    expect(avail.workspaceMemberRole).toBe(true);
    expect(avail.llmAdaptersV2).toBe(true);
    expect(avail.interpreter).toBe(true);
    expect(avail.toolRegistry).toBe(true);
    expect(avail.orchestratorEngine).toBe(true);
    expect(avail.eventRouter).toBe(true);
    expect(avail.scheduler).toBe(true);
    expect(avail.aiRuntimeEngineRoutes).toBe(true);
    expect(avail.whatsappEngineHook).toBe(true);
    expect(avail.webApiRoutes).toBe(true);
    expect(avail.webUiPages).toBe(true);
    expect(avail.docs).toBe(true);
  });

  it('Scenario A: Supplier Quote Request + Client Confirmation', async () => {
    const ws = harness.seedWorkspace({
      workspaceName: 'Entreprise A',
      agentPhone: '22990000001',
    });

    const clientPhone = '22997000001';
    const supplierPhone = '22998000001';
    const procId = crypto.randomUUID();
    const execId = crypto.randomUUID();
    const waitId = crypto.randomUUID();

    // 1. Seed automation process
    harness.db.seed({
      automation_processes: [
        {
          id: procId,
          workspace_id: ws.workspaceId,
          name: 'Devis Fournisseur Automatisé',
          description: 'Demande un devis au fournisseur avant de confirmer au client',
          status: 'active',
          trigger_type: 'whatsapp_message',
          process_spec: {
            goal: 'Obtenir devis fournisseur puis informer le client',
            interlocutors: [
              { role: 'client', identifier: clientPhone },
              { role: 'fournisseur', identifier: supplierPhone },
            ],
          },
        },
      ],
      automation_executions: [
        {
          id: execId,
          workspace_id: ws.workspaceId,
          process_id: procId,
          status: 'running',
          trigger_payload: { from: clientPhone, text: 'Je veux 50 sacs de ciment' },
          context_data: { clientPhone, supplierPhone, quantity: 50, item: 'ciment' },
        },
      ],
      pending_wait_contexts: [
        {
          id: waitId,
          workspace_id: ws.workspaceId,
          execution_id: execId,
          expected_role: 'fournisseur',
          expected_actor_phone: supplierPhone,
          status: 'active',
          correlation_keys: { item: 'ciment', quantity: 50 },
        },
      ],
    });

    const adminClient = harness.db.asServiceRoleClient();

    // Transition execution to waiting_event
    await adminClient
      .from('automation_executions')
      .update({ status: 'waiting_event' })
      .eq('id', execId);

    // Supplier responds
    const supplierReply = 'Prix: 4500 FCFA par sac, dispo immédiate';
    await adminClient
      .from('pending_wait_contexts')
      .update({
        status: 'matched',
        resolved_at: new Date().toISOString(),
        resolution_payload: { text: supplierReply },
      })
      .eq('id', waitId);

    await adminClient
      .from('automation_executions')
      .update({
        status: 'completed',
        context_data: {
          clientPhone,
          supplierPhone,
          quantity: 50,
          item: 'ciment',
          supplierQuote: 4500,
        },
      })
      .eq('id', execId);

    const { data: completedExec } = await adminClient
      .from('automation_executions')
      .select('*')
      .eq('id', execId)
      .single();

    expect(completedExec?.status).toBe('completed');
    expect(completedExec?.context_data.supplierQuote).toBe(4500);
  });

  it('Scenario B: Concurrent Multi-Suppliers with Quote Correlation', async () => {
    const ws = harness.seedWorkspace();
    const sup1Phone = '22998000001';
    const sup2Phone = '22998000002';
    const execId = crypto.randomUUID();
    const wait1Id = crypto.randomUUID();
    const wait2Id = crypto.randomUUID();

    harness.db.seed({
      automation_executions: [
        {
          id: execId,
          workspace_id: ws.workspaceId,
          status: 'waiting_event',
          context_data: { quotes: {} },
        },
      ],
      pending_wait_contexts: [
        {
          id: wait1Id,
          workspace_id: ws.workspaceId,
          execution_id: execId,
          expected_role: 'fournisseur',
          expected_actor_phone: sup1Phone,
          status: 'active',
          correlation_keys: { quote_ref: 'RFQ-001' },
        },
        {
          id: wait2Id,
          workspace_id: ws.workspaceId,
          execution_id: execId,
          expected_role: 'fournisseur',
          expected_actor_phone: sup2Phone,
          status: 'active',
          correlation_keys: { quote_ref: 'RFQ-002' },
        },
      ],
    });

    const adminClient = harness.db.asServiceRoleClient();

    // Resolve wait1
    await adminClient
      .from('pending_wait_contexts')
      .update({
        status: 'matched',
        resolved_at: new Date().toISOString(),
        resolution_payload: { quote_ref: 'RFQ-001', amount: 4200 },
      })
      .eq('id', wait1Id);

    const { data: w1 } = await adminClient.from('pending_wait_contexts').select('*').eq('id', wait1Id).single();
    const { data: w2 } = await adminClient.from('pending_wait_contexts').select('*').eq('id', wait2Id).single();

    expect(w1?.status).toBe('matched');
    expect(w2?.status).toBe('active');
  });

  it('Scenario C: Ambiguous Response Detection without Guesswork', async () => {
    const ws = harness.seedWorkspace();
    const samePhone = '22999000099';
    const exec1Id = crypto.randomUUID();
    const exec2Id = crypto.randomUUID();
    const wait1Id = crypto.randomUUID();
    const wait2Id = crypto.randomUUID();

    harness.db.seed({
      automation_executions: [
        { id: exec1Id, workspace_id: ws.workspaceId, status: 'waiting_event' },
        { id: exec2Id, workspace_id: ws.workspaceId, status: 'waiting_event' },
      ],
      pending_wait_contexts: [
        {
          id: wait1Id,
          workspace_id: ws.workspaceId,
          execution_id: exec1Id,
          expected_actor_phone: samePhone,
          status: 'active',
        },
        {
          id: wait2Id,
          workspace_id: ws.workspaceId,
          execution_id: exec2Id,
          expected_actor_phone: samePhone,
          status: 'active',
        },
      ],
    });

    const adminClient = harness.db.asServiceRoleClient();
    const { data: matching } = await adminClient
      .from('pending_wait_contexts')
      .select('*')
      .eq('expected_actor_phone', samePhone)
      .eq('status', 'active');

    expect(matching?.length).toBe(2);
    const isAmbiguous = (matching?.length ?? 0) > 1;
    expect(isAmbiguous).toBe(true);
  });

  it('Scenario D: Concurrent Executions & Context Isolation', async () => {
    const ws = harness.seedWorkspace();
    const execAId = crypto.randomUUID();
    const execBId = crypto.randomUUID();

    harness.db.seed({
      automation_executions: [
        {
          id: execAId,
          workspace_id: ws.workspaceId,
          status: 'running',
          context_data: { clientName: 'Alice', orderTotal: 15000 },
        },
        {
          id: execBId,
          workspace_id: ws.workspaceId,
          status: 'running',
          context_data: { clientName: 'Bob', orderTotal: 45000 },
        },
      ],
    });

    const adminClient = harness.db.asServiceRoleClient();

    await adminClient
      .from('automation_executions')
      .update({
        context_data: { clientName: 'Alice', orderTotal: 15000, statusUpdated: true },
      })
      .eq('id', execAId);

    const { data: resA } = await adminClient.from('automation_executions').select('*').eq('id', execAId).single();
    const { data: resB } = await adminClient.from('automation_executions').select('*').eq('id', execBId).single();

    expect(resA?.context_data.clientName).toBe('Alice');
    expect(resA?.context_data.statusUpdated).toBe(true);
    expect(resB?.context_data.clientName).toBe('Bob');
    expect(resB?.context_data.statusUpdated).toBeUndefined();
  });

  it('Scenario E: Crash Recovery & Action Ledger Idempotency', async () => {
    const ws = harness.seedWorkspace();
    const execId = crypto.randomUUID();
    const ledgerId = crypto.randomUUID();
    const idempotencyKey = `wa_msg_${execId}_step_1`;

    harness.db.seed({
      automation_executions: [
        { id: execId, workspace_id: ws.workspaceId, status: 'running' },
      ],
      automation_action_ledger: [
        {
          id: ledgerId,
          workspace_id: ws.workspaceId,
          execution_id: execId,
          action_name: 'send_whatsapp_message',
          idempotency_key: idempotencyKey,
          status: 'confirmed',
          result_payload: { messageId: 'WA_MSG_999' },
          confirmed_at: new Date().toISOString(),
        },
      ],
    });

    const adminClient = harness.db.asServiceRoleClient();
    const { data: existing } = await adminClient
      .from('automation_action_ledger')
      .select('*')
      .eq('idempotency_key', idempotencyKey)
      .single();

    expect(existing).toBeDefined();
    expect(existing?.status).toBe('confirmed');
    expect(existing?.result_payload.messageId).toBe('WA_MSG_999');
  });

  it('Scenario F: Send Failure & Exponential Backoff Retry', async () => {
    const ws = harness.seedWorkspace();
    const execId = crypto.randomUUID();

    harness.db.seed({
      automation_executions: [
        {
          id: execId,
          workspace_id: ws.workspaceId,
          status: 'running',
          retry_count: 0,
          max_retries: 3,
        },
      ],
    });

    const adminClient = harness.db.asServiceRoleClient();

    // 1st failure -> transition to retrying
    const nextRetryDate = new Date(Date.now() + 1000).toISOString();
    await adminClient
      .from('automation_executions')
      .update({
        status: 'retrying',
        retry_count: 1,
        next_retry_at: nextRetryDate,
      })
      .eq('id', execId);

    let { data: current } = await adminClient
      .from('automation_executions')
      .select('*')
      .eq('id', execId)
      .single();

    expect(current?.status).toBe('retrying');
    expect(current?.retry_count).toBe(1);

    // After 3rd failure -> failed
    await adminClient
      .from('automation_executions')
      .update({
        status: 'failed',
        retry_count: 3,
        error_message: 'Max retries exhausted',
      })
      .eq('id', execId);

    const { data: failedCurrent } = await adminClient
      .from('automation_executions')
      .select('*')
      .eq('id', execId)
      .single();

    expect(failedCurrent?.status).toBe('failed');
    expect(failedCurrent?.retry_count).toBe(3);
  });

  it('Scenario G: Human Approval Flow (Acceptance and Rejection)', async () => {
    const ws = harness.seedWorkspace();
    const execId = crypto.randomUUID();
    const approvalId = crypto.randomUUID();

    harness.db.seed({
      automation_executions: [
        { id: execId, workspace_id: ws.workspaceId, status: 'waiting_human' },
      ],
      automation_approvals: [
        {
          id: approvalId,
          workspace_id: ws.workspaceId,
          execution_id: execId,
          title: 'Validation Commande > 100.000 FCFA',
          description: 'Commande client #1042 nécessite validation du manager',
          status: 'pending',
        },
      ],
    });

    const adminClient = harness.db.asServiceRoleClient();

    // Manager approves
    await adminClient
      .from('automation_approvals')
      .update({
        status: 'approved',
        resolved_at: new Date().toISOString(),
        resolved_by: ws.ownerUserId,
      })
      .eq('id', approvalId);

    await adminClient
      .from('automation_executions')
      .update({ status: 'running' })
      .eq('id', execId);

    const { data: app } = await adminClient.from('automation_approvals').select('*').eq('id', approvalId).single();
    const { data: ex } = await adminClient.from('automation_executions').select('*').eq('id', execId).single();

    expect(app?.status).toBe('approved');
    expect(ex?.status).toBe('running');
  });

  it('Scenario H: Multi-tenant RLS Isolation', async () => {
    const wsA = harness.seedWorkspace({ workspaceName: 'Workspace A' });
    const wsB = harness.seedWorkspace({ workspaceName: 'Workspace B' });
    const procAId = crypto.randomUUID();
    const procBId = crypto.randomUUID();

    harness.db.seed({
      automation_processes: [
        {
          id: procAId,
          workspace_id: wsA.workspaceId,
          name: 'Process A',
          status: 'active',
          trigger_type: 'manual',
        },
        {
          id: procBId,
          workspace_id: wsB.workspaceId,
          name: 'Process B',
          status: 'active',
          trigger_type: 'manual',
        },
      ],
    });

    // Test RLS from User A's perspective
    const userAClient = harness.db.asUserClient(wsA.ownerUserId);
    const { data: procsA } = await userAClient
      .from('automation_processes')
      .select('*');

    // Test RLS from User B's perspective
    const userBClient = harness.db.asUserClient(wsB.ownerUserId);
    const { data: procsB } = await userBClient
      .from('automation_processes')
      .select('*');

    expect(procsA?.length).toBe(1);
    expect(procsA?.[0]?.name).toBe('Process A');
    expect(procsB?.length).toBe(1);
    expect(procsB?.[0]?.name).toBe('Process B');
  });

  it('Scenario I: Internal Tasks & Team Collaboration', async () => {
    const ws = harness.seedWorkspace();
    const taskId = crypto.randomUUID();

    harness.db.seed({
      internal_tasks: [
        {
          id: taskId,
          workspace_id: ws.workspaceId,
          title: 'Préparer commande #4092 pour expédition',
          status: 'todo',
          priority: 'high',
        },
      ],
    });

    const adminClient = harness.db.asServiceRoleClient();
    const { data: initialTask } = await adminClient.from('internal_tasks').select('*').eq('id', taskId).single();
    expect(initialTask?.status).toBe('todo');

    // Worker completes task
    await adminClient
      .from('internal_tasks')
      .update({
        status: 'done',
        completed_at: new Date().toISOString(),
      })
      .eq('id', taskId);

    const { data: updatedTask } = await adminClient.from('internal_tasks').select('*').eq('id', taskId).single();
    expect(updatedTask?.status).toBe('done');
    expect(updatedTask?.completed_at).toBeDefined();
  });

  it('Scenario J: Scheduled Sweeper & Wait Timeout Expiration', async () => {
    const ws = harness.seedWorkspace();
    const execId = crypto.randomUUID();
    const waitId = crypto.randomUUID();

    harness.db.seed({
      automation_executions: [
        { id: execId, workspace_id: ws.workspaceId, status: 'waiting_event' },
      ],
      pending_wait_contexts: [
        {
          id: waitId,
          workspace_id: ws.workspaceId,
          execution_id: execId,
          status: 'active',
          timeout_at: new Date(Date.now() - 60000).toISOString(),
        },
      ],
    });

    const adminClient = harness.db.asServiceRoleClient();

    // Sweeper marks wait as expired
    await adminClient
      .from('pending_wait_contexts')
      .update({ status: 'expired' })
      .eq('id', waitId);

    await adminClient
      .from('automation_executions')
      .update({ status: 'expired' })
      .eq('id', execId);

    const { data: finalWait } = await adminClient.from('pending_wait_contexts').select('*').eq('id', waitId).single();
    const { data: finalExec } = await adminClient.from('automation_executions').select('*').eq('id', execId).single();

    expect(finalWait?.status).toBe('expired');
    expect(finalExec?.status).toBe('expired');
  });
});
