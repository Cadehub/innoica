import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { getActiveWorkspaceContext } from '../apps/web/src/lib/workspace';

const MIGRATION_PATH = path.resolve(
  __dirname,
  '../packages/database/migrations/20261121000015_universal_automation_engine_v2.sql'
);

function extractTableBlock(sql: string, tableName: string): string {
  const escaped = tableName.replace('.', '\\.');
  const regex = new RegExp(`CREATE TABLE IF NOT EXISTS ${escaped}\\s*\\([\\s\\S]*?\\);`, 'i');
  const match = sql.match(regex);
  return match ? match[0] : '';
}

function extractWorkerFunctions(sql: string): Array<{ name: string; body: string }> {
  const results: Array<{ name: string; body: string }> = [];
  const regex =
    /CREATE OR REPLACE FUNCTION public\.(worker_[a-z0-9_]+)[\s\S]*?GRANT EXECUTE ON FUNCTION public\.\1[^;]*;/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(sql)) !== null) {
    results.push({ name: match[1], body: match[0] });
  }
  return results;
}

describe('M1 Database Migration 000015, RLS, Worker RPCs & Workspace Role Context', () => {
  describe('Migration 000015 Schema, Multi-Tenant Isolation & Legacy Hygiene', () => {
    it('verifies migration 000015 exists on disk', () => {
      expect(fs.existsSync(MIGRATION_PATH)).toBe(true);
    });

    it('creates all 7 automation tables with workspace_id FK, RLS enabled, and workspace policies', () => {
      const sql = fs.readFileSync(MIGRATION_PATH, 'utf8');
      const tables = [
        'public.automation_processes',
        'public.automation_executions',
        'public.pending_wait_contexts',
        'public.automation_approvals',
        'public.internal_tasks',
        'public.automation_execution_events',
        'public.automation_action_ledger',
      ];

      for (const table of tables) {
        const block = extractTableBlock(sql, table);
        expect(block.length).toBeGreaterThan(0);
        expect(block).toMatch(
          /workspace_id\s+UUID\s+NOT\s+NULL\s+REFERENCES\s+public\.workspaces\(id\)\s+ON\s+DELETE\s+CASCADE/i
        );
        expect(sql).toContain(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY;`);
      }

      // Check RLS isolation helper usage across all 7 tables
      expect(sql).toContain('public.is_workspace_member(workspace_id)');
      // Approvals restrict UPDATE/DELETE to owner/admin
      expect(sql).toContain('automation_approvals_update_admin');
      expect(sql).toContain("wm.role IN ('owner', 'admin')");
    });

    it('enforces reconciled statuses, 11 execution states, 5 roles, and unique ledger constraint', () => {
      const sql = fs.readFileSync(MIGRATION_PATH, 'utf8');

      // 11 execution states
      for (const status of [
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
      ]) {
        expect(sql).toContain(`'${status}'`);
      }

      // 5 interlocutor roles
      for (const role of ['client', 'fournisseur', 'responsable', 'collaborateur', 'transporteur']) {
        expect(sql).toContain(`'${role}'`);
      }

      // Reconciled pending_wait_contexts status
      const waitBlock = extractTableBlock(sql, 'public.pending_wait_contexts');
      expect(waitBlock).toMatch(/DEFAULT\s+'active'/i);
      expect(waitBlock).toMatch(/CHECK\s*\(\s*status\s+IN\s*\(\s*'active'\s*,\s*'matched'\s*,\s*'expired'\s*,\s*'cancelled'\s*\)\s*\)/i);

      // Reconciled automation_approvals status & required columns
      const approvalsBlock = extractTableBlock(sql, 'public.automation_approvals');
      expect(approvalsBlock).toMatch(/CHECK\s*\(\s*status\s+IN\s*\(\s*'pending'\s*,\s*'approved'\s*,\s*'rejected'\s*,\s*'expired'\s*\)\s*\)/i);
      expect(approvalsBlock).toContain('requested_by_execution');
      expect(approvalsBlock).toContain('decided_by');
      expect(approvalsBlock).toContain('decision_comment');
      expect(approvalsBlock).toContain('decided_at');

      // Reconciled automation_action_ledger status & unique constraint
      const ledgerBlock = extractTableBlock(sql, 'public.automation_action_ledger');
      expect(ledgerBlock).toMatch(/CHECK\s*\(\s*status\s+IN\s*\(\s*'pending'\s*,\s*'confirmed'\s*,\s*'failed'\s*\)\s*\)/i);
      expect(ledgerBlock).toMatch(/UNIQUE\s*\(\s*workspace_id\s*,\s*execution_id\s*,\s*idempotency_key\s*\)/i);
      expect(ledgerBlock).toContain('external_message_id');
      expect(ledgerBlock).toContain('confirmed_at');

      // internal_tasks columns
      const tasksBlock = extractTableBlock(sql, 'public.internal_tasks');
      expect(tasksBlock).toContain('assigned_contact_id');
      expect(tasksBlock).toContain('assigned_user_id');
      expect(tasksBlock).toContain('assignee_role');

      // automation_executions columns
      const execBlock = extractTableBlock(sql, 'public.automation_executions');
      expect(execBlock).toContain('active_actor_role');
      expect(execBlock).toContain('next_run_at');
      expect(execBlock).toContain('lock_token');
      expect(execBlock).toContain('locked_until');
      expect(execBlock).toContain('error_message');
    });

    it('contains ZERO forbidden legacy or nonexistent table references', () => {
      const sql = fs.readFileSync(MIGRATION_PATH, 'utf8');
      expect(sql).not.toMatch(/legacy_workflow_/i);
      expect(sql).not.toMatch(/\bworkflow_definitions\b/i);
      expect(sql).not.toMatch(/\bworkflow_executions\b/i);
      expect(sql).not.toMatch(/\bstore_products\b/i);
      expect(sql).not.toMatch(/\bwhatsapp_group_configs\b/i);
      expect(sql).not.toMatch(/\bwhatsapp_channel_configs\b/i);

      // Uses real catalog tables
      expect(sql).toContain('public.products');
      expect(sql).toContain('public.product_variants');
      expect(sql).toContain('public.store_orders');
    });
  });

  describe('Worker RPC Security, Tenant Scoping & Concurrency Safety', () => {
    it('defines all required worker_* RPCs with SECURITY DEFINER, worker secret check, and anon grant', () => {
      const sql = fs.readFileSync(MIGRATION_PATH, 'utf8');
      const funcs = extractWorkerFunctions(sql);
      const funcNames = funcs.map((f) => f.name);

      const requiredRpcs = [
        'worker_get_automation_context',
        'worker_create_automation_execution',
        'worker_transition_execution',
        'worker_claim_action_idempotency',
        'worker_complete_action_idempotency',
        'worker_create_wait_context',
        'worker_resolve_wait_context',
        'worker_find_matching_waits',
        'worker_create_approval',
        'worker_resolve_approval',
        'worker_claim_due_automation_jobs',
        'worker_update_process_schedule',
        'worker_crud_internal_task',
        'worker_query_products',
        'worker_query_store_orders',
        'worker_update_store_order_status_safe',
        'worker_query_contacts',
        'worker_get_workspace_byok_agent',
        'worker_query_workspace_business_data',
      ];

      for (const rpc of requiredRpcs) {
        expect(funcNames).toContain(rpc);
      }

      for (const fn of funcs) {
        expect(fn.body).toContain('p_worker_secret TEXT');
        expect(fn.body).toContain('SECURITY DEFINER');
        expect(fn.body).toContain('SET search_path = public, private');
        expect(fn.body.slice(0, 1200)).toContain('private.is_authorized_worker(p_worker_secret)');
        expect(fn.body).toMatch(/GRANT EXECUTE ON FUNCTION public\.[a-z0-9_]+\([^)]*\)\s+TO anon, authenticated, service_role;/i);

        if (fn.name !== 'worker_claim_due_automation_jobs') {
          expect(fn.body).toContain('p_workspace_id UUID');
          expect(fn.body).toMatch(/workspace_id\s*=\s*p_workspace_id/i);
        }
      }
    });

    it('uses FOR UPDATE SKIP LOCKED in worker_claim_due_automation_jobs and zero dynamic EXECUTE in business data queries', () => {
      const sql = fs.readFileSync(MIGRATION_PATH, 'utf8');
      const funcs = extractWorkerFunctions(sql);

      const claimJobsFn = funcs.find((f) => f.name === 'worker_claim_due_automation_jobs');
      expect(claimJobsFn).toBeDefined();
      expect(claimJobsFn!.body).toMatch(/FOR\s+UPDATE\s+SKIP\s+LOCKED/i);
      expect(claimJobsFn!.body).toContain("'workspaceId', workspace_id");

      const queryDataFn = funcs.find((f) => f.name === 'worker_query_workspace_business_data');
      expect(queryDataFn).toBeDefined();
      const queryDataPlpgsqlBody = queryDataFn!.body.split('$$')[1] ?? '';
      expect(queryDataPlpgsqlBody).not.toMatch(/\bEXECUTE\s+/i);

      const cancelOrderFn = funcs.find((f) => f.name === 'worker_update_store_order_status_safe');
      expect(cancelOrderFn).toBeDefined();
      expect(cancelOrderFn!.body).toContain('stock_quantity = stock_quantity + v_item.quantity');
    });

    it('remediates unassigned RECORD accesses, approval RBAC, cross-tenant FKs, crash recovery, idempotency, and audit immutability', () => {
      const sql = fs.readFileSync(MIGRATION_PATH, 'utf8');
      const funcs = extractWorkerFunctions(sql);
      const getFn = (name: string) => {
        const found = funcs.find((f) => f.name === name);
        expect(found).toBeDefined();
        return found!.body;
      };

      // 1. Zero non-loop unassigned RECORD declarations across worker_* functions
      for (const fn of funcs) {
        const declareSection = fn.body.split(/DECLARE/i)[1]?.split(/BEGIN/i)[0] ?? '';
        const recordDecls = declareSection.match(/\bv_[a-z0-9_]+\s+RECORD\s*;/gi) ?? [];
        const nonLoopRecordDecls = recordDecls.filter((d) => !/^v_item\s+RECORD\s*;$/i.test(d.trim()));
        expect(nonLoopRecordDecls).toEqual([]);
      }

      // 2. worker_get_workspace_byok_agent uses %ROWTYPE and v_has_cred := FOUND
      const byokFn = getFn('worker_get_workspace_byok_agent');
      expect(byokFn).toContain('public.ai_credentials%ROWTYPE');
      expect(byokFn).toContain('v_has_cred BOOLEAN := FALSE');
      expect(byokFn).toContain('v_has_cred := FOUND');
      expect(byokFn).not.toContain('v_cred.id IS NULL');

      // 3. worker_update_store_order_status_safe uses %ROWTYPE and IF NOT FOUND
      const orderFn = getFn('worker_update_store_order_status_safe');
      expect(orderFn).toContain('public.store_orders%ROWTYPE');
      expect(orderFn).toContain('IF NOT FOUND THEN');
      expect(orderFn).not.toContain('v_order.id IS NULL');

      // 4. automation_approvals INSERT policy & worker_resolve_approval RBAC + expiry
      const insertApprovalPolicy = sql.match(
        /CREATE POLICY "automation_approvals_insert_member"[\s\S]*?;/i
      )?.[0] ?? '';
      expect(insertApprovalPolicy).toContain("status = 'pending'");
      expect(insertApprovalPolicy).toContain('decided_by IS NULL');
      expect(insertApprovalPolicy).toContain('decided_at IS NULL');
      expect(insertApprovalPolicy).toContain('automation_executions');

      const resolveApprovalFn = getFn('worker_resolve_approval');
      expect(resolveApprovalFn).toContain(
        "IF p_decision IN ('approved', 'rejected') AND p_reviewer_user_id IS NULL THEN"
      );
      expect(resolveApprovalFn).toContain('v_approval.expires_at <= NOW()');

      // 5. Cross-tenant FK checks in worker_crud_internal_task, worker_resolve_wait_context & RLS WITH CHECK
      const crudTaskFn = getFn('worker_crud_internal_task');
      expect(crudTaskFn).toContain('public.contacts c');
      expect(crudTaskFn).toContain('public.workspace_members wm');

      const resolveWaitFn = getFn('worker_resolve_wait_context');
      expect(resolveWaitFn).toContain('INNER JOIN public.conversations c');
      expect(resolveWaitFn).toContain('a.workspace_id = p_workspace_id');
      expect(resolveWaitFn).toContain("IF p_status = 'matched' AND v_wait.status <> 'active' THEN");

      const execPolicy = sql.match(
        /CREATE POLICY "automation_executions_workspace_isolation"[\s\S]*?;/i
      )?.[0] ?? '';
      expect(execPolicy).toContain('public.automation_processes');
      expect(execPolicy).toContain('public.agents');

      const waitPolicy = sql.match(
        /CREATE POLICY "pending_wait_contexts_workspace_isolation"[\s\S]*?;/i
      )?.[0] ?? '';
      expect(waitPolicy).toContain('public.automation_executions');
      expect(waitPolicy).toContain('public.contacts');
      expect(waitPolicy).toContain('public.messages');

      const taskPolicy = sql.match(
        /CREATE POLICY "internal_tasks_workspace_isolation"[\s\S]*?;/i
      )?.[0] ?? '';
      expect(taskPolicy).toContain('public.automation_executions');
      expect(taskPolicy).toContain('public.contacts');
      expect(taskPolicy).toContain('public.workspace_members');

      // 6. Crash recovery, idempotency, terminal-state immutability & wait correlation
      const claimJobsFn = getFn('worker_claim_due_automation_jobs');
      expect(claimJobsFn).toContain('gen_random_uuid()::text');
      expect(claimJobsFn).toContain("'lockToken', lock_token");
      expect(claimJobsFn).toContain("e.status = 'running'");
      expect(claimJobsFn).toContain('e.locked_until <= NOW()');

      const completeIdempFn = getFn('worker_complete_action_idempotency');
      expect(completeIdempFn).toContain("AND status <> 'confirmed'");
      expect(completeIdempFn).toContain("IF v_row.status = 'confirmed' THEN");
      expect(completeIdempFn).toContain('action_already_confirmed');

      const transitionFn = getFn('worker_transition_execution');
      expect(transitionFn).toContain("IF v_exec.status IN ('completed', 'failed', 'cancelled', 'expired') THEN");
      expect(transitionFn).toContain("NULLIF(p_state_patch->>'nextRetryAt', '')");
      expect(transitionFn).toContain("NULLIF(p_state_patch->>'nextRunAt', '')");
      expect(transitionFn).toContain("NULLIF(p_state_patch->>'lockedUntil', '')");
      expect(transitionFn).toContain("NULLIF(p_state_patch->>'activeActorRole', '')");

      const findWaitsFn = getFn('worker_find_matching_waits');
      expect(findWaitsFn).toContain("NULLIF(p_quoted_wa_message_id, '')");
      expect(findWaitsFn).toContain("NULLIF(p_correlation_id, '')");
      expect(findWaitsFn).toContain("split_part(split_part(COALESCE(w.expected_reply_jid, ''), '@', 1), ':', 1)");

      // 7. Audit & ledger immutability (authenticated SELECT-only)
      expect(sql).toContain('CREATE POLICY "automation_execution_events_select_member"');
      expect(sql).toContain('CREATE POLICY "automation_action_ledger_select_member"');
      expect(sql).toContain('REVOKE ALL ON TABLE public.automation_execution_events FROM authenticated;');
      expect(sql).toContain('GRANT SELECT ON TABLE public.automation_execution_events TO authenticated;');
      expect(sql).toContain('REVOKE ALL ON TABLE public.automation_action_ledger FROM authenticated;');
      expect(sql).toContain('GRANT SELECT ON TABLE public.automation_action_ledger TO authenticated;');
    });
  });

  describe('ActiveWorkspaceContext memberRole Hydration', () => {
    function createMockSupabase(options: {
      user?: { id: string; email?: string; user_metadata?: Record<string, unknown> } | null;
      userErr?: unknown;
      member?: unknown;
      retryMember?: unknown;
      bootstrapErr?: unknown;
      profile?: unknown;
      quotaData?: unknown;
    }) {
      let memberCallCount = 0;
      const rpcMock = vi.fn(async (fnName: string) => {
        if (fnName === 'bootstrap_user_workspace') {
          return { data: null, error: options.bootstrapErr ?? null };
        }
        if (fnName === 'get_workspace_quota_snapshot') {
          return { data: options.quotaData ?? null, error: null };
        }
        return { data: null, error: null };
      });

      const fromMock = vi.fn((table: string) => {
        if (table === 'workspace_members') {
          return {
            select: () => ({
              eq: () => ({
                order: () => ({
                  limit: () => ({
                    maybeSingle: async () => {
                      memberCallCount += 1;
                      if (memberCallCount === 1) {
                        return { data: options.member ?? null, error: null };
                      }
                      return { data: options.retryMember ?? null, error: null };
                    },
                  }),
                }),
              }),
            }),
          };
        }
        if (table === 'profiles') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: options.profile ?? null, error: null }),
              }),
            }),
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      });

      return {
        auth: {
          getUser: async () => ({
            data: { user: options.user ?? null },
            error: options.userErr ?? null,
          }),
        },
        from: fromMock,
        rpc: rpcMock,
      };
    }

    it('returns null when auth.getUser returns null or error', async () => {
      const supabaseNoUser = createMockSupabase({ user: null });
      expect(await getActiveWorkspaceContext(supabaseNoUser)).toBeNull();

      const supabaseErr = createMockSupabase({
        user: { id: 'u1', email: 'a@b.com' },
        userErr: new Error('Invalid JWT'),
      });
      expect(await getActiveWorkspaceContext(supabaseErr)).toBeNull();
    });

    it('hydrates memberRole accurately for owner, admin, member, and agent', async () => {
      for (const role of ['owner', 'admin', 'member', 'agent'] as const) {
        const supabase = createMockSupabase({
          user: { id: 'user-1', email: 'test@innoica.com' },
          member: {
            workspace_id: 'ws-1',
            role,
            workspaces: {
              id: 'ws-1',
              name: 'Workspace Test',
              slug: 'workspace-test',
              owner_id: 'owner-user',
              plan_id: null,
              status: 'active',
            },
          },
        });

        const ctx = await getActiveWorkspaceContext(supabase);
        expect(ctx).not.toBeNull();
        expect(ctx!.memberRole).toBe(role);
        expect(ctx!.workspace.id).toBe('ws-1');
      }
    });

    it('runs bootstrap_user_workspace when initial membership is missing and resolves owner', async () => {
      const supabase = createMockSupabase({
        user: { id: 'user-new', email: 'new@innoica.com', user_metadata: { full_name: 'Alice' } },
        member: null,
        retryMember: {
          workspace_id: 'ws-new',
          role: 'owner',
          workspaces: {
            id: 'ws-new',
            name: 'Alice Workspace',
            slug: 'alice-ws',
            owner_id: 'user-new',
            plan_id: null,
            status: 'active',
          },
        },
      });

      const ctx = await getActiveWorkspaceContext(supabase);
      expect(supabase.rpc).toHaveBeenCalledWith('bootstrap_user_workspace', {
        p_full_name: 'Alice',
      });
      expect(ctx).not.toBeNull();
      expect(ctx!.memberRole).toBe('owner');
    });

    it('handles array-wrapped workspaces join and returns null on empty workspaces array', async () => {
      const supabaseArray = createMockSupabase({
        user: { id: 'user-1', email: 'test@innoica.com' },
        member: {
          workspace_id: 'ws-1',
          role: 'admin',
          workspaces: [
            {
              id: 'ws-1',
              name: 'WS Array',
              slug: 'ws-array',
              owner_id: 'owner-1',
              plan_id: null,
              status: 'active',
            },
          ],
        },
      });
      const ctx = await getActiveWorkspaceContext(supabaseArray);
      expect(ctx).not.toBeNull();
      expect(ctx!.memberRole).toBe('admin');

      const supabaseEmptyArray = createMockSupabase({
        user: { id: 'user-1', email: 'test@innoica.com' },
        member: {
          workspace_id: 'ws-1',
          role: 'admin',
          workspaces: [],
        },
      });
      expect(await getActiveWorkspaceContext(supabaseEmptyArray)).toBeNull();
      expect(supabaseEmptyArray.rpc).toHaveBeenCalledWith('bootstrap_user_workspace', {
        p_full_name: null,
      });

      const supabaseEmptyArrayRecovered = createMockSupabase({
        user: { id: 'user-1', email: 'test@innoica.com', user_metadata: { full_name: 'Bob' } },
        member: {
          workspace_id: 'ws-1',
          role: 'admin',
          workspaces: [],
        },
        retryMember: {
          workspace_id: 'ws-bootstrapped',
          role: 'owner',
          workspaces: {
            id: 'ws-bootstrapped',
            name: 'Bob Workspace',
            slug: 'bob-ws',
            owner_id: 'user-1',
            plan_id: null,
            status: 'active',
          },
        },
      });
      const recoveredCtx = await getActiveWorkspaceContext(supabaseEmptyArrayRecovered);
      expect(supabaseEmptyArrayRecovered.rpc).toHaveBeenCalledWith('bootstrap_user_workspace', {
        p_full_name: 'Bob',
      });
      expect(recoveredCtx).not.toBeNull();
      expect(recoveredCtx!.workspace.id).toBe('ws-bootstrapped');
      expect(recoveredCtx!.memberRole).toBe('owner');

      const supabaseBootstrapFailed = createMockSupabase({
        user: { id: 'user-err', email: 'err@innoica.com' },
        member: null,
        bootstrapErr: new Error('bootstrap rpc failed'),
      });
      expect(await getActiveWorkspaceContext(supabaseBootstrapFailed)).toBeNull();
    });

    it('fails closed to member for non-owners and falls back to owner only if ws.owner_id === user.id', async () => {
      const nonOwnerUnknownRole = createMockSupabase({
        user: { id: 'user-2', email: 'member@innoica.com' },
        member: {
          workspace_id: 'ws-1',
          role: 'super_unknown_role',
          workspaces: {
            id: 'ws-1',
            name: 'WS',
            slug: 'ws',
            owner_id: 'user-owner',
            plan_id: null,
            status: 'active',
          },
        },
      });
      const ctxNonOwner = await getActiveWorkspaceContext(nonOwnerUnknownRole);
      expect(ctxNonOwner!.memberRole).toBe('member');

      const undefinedOwnerId = createMockSupabase({
        user: { id: undefined as unknown as string, email: 'anon@innoica.com' },
        member: {
          workspace_id: 'ws-1',
          role: undefined,
          workspaces: {
            id: 'ws-1',
            name: 'WS',
            slug: 'ws',
            owner_id: undefined,
            plan_id: null,
            status: 'active',
          },
        },
      });
      const ctxUndefinedOwner = await getActiveWorkspaceContext(undefinedOwnerId);
      expect(ctxUndefinedOwner!.memberRole).toBe('member');

      const ownerMissingRole = createMockSupabase({
        user: { id: 'user-owner', email: 'owner@innoica.com' },
        member: {
          workspace_id: 'ws-1',
          role: undefined,
          workspaces: {
            id: 'ws-1',
            name: 'WS',
            slug: 'ws',
            owner_id: 'user-owner',
            plan_id: null,
            status: 'active',
          },
        },
      });
      const ctxOwner = await getActiveWorkspaceContext(ownerMissingRole);
      expect(ctxOwner!.memberRole).toBe('owner');
    });
  });
});
