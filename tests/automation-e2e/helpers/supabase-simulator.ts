import crypto from 'node:crypto';

export type SimulatorRow = Record<string, any>;

export interface SimulatorError {
  message: string;
  code?: string;
  details?: string | null;
  hint?: string | null;
}

export interface SimulatorResult<T = any> {
  data: T;
  error: SimulatorError | null;
  count?: number | null;
}

export type AuthMode = 'anon' | 'user' | 'worker' | 'service_role';

export interface SimulatorAuthContext {
  mode: AuthMode;
  userId?: string;
  email?: string;
  userMetadata?: Record<string, unknown>;
  isServiceRole?: boolean;
}

export interface SupabaseSimulatorOptions {
  workerSecret?: string;
  serviceRoleKey?: string;
  now?: () => Date;
}

export const DEFAULT_SIMULATOR_WORKER_SECRET = 'e2e_worker_secret_min_16_chars_001';
export const DEFAULT_SIMULATOR_SERVICE_ROLE_KEY = 'e2e-service-role-key-innoica';

const EXECUTION_STATUS_SET = new Set([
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

const INTERLOCUTOR_ROLE_SET = new Set([
  'client',
  'fournisseur',
  'responsable',
  'collaborateur',
  'transporteur',
]);

const WORKSPACE_MEMBER_ROLE_SET = new Set(['owner', 'admin', 'member', 'agent']);

const APPROVAL_STATUS_SET = new Set(['pending', 'approved', 'rejected', 'expired']);

const PENDING_WAIT_STATUS_SET = new Set(['active', 'matched', 'expired', 'cancelled']);

const ACTION_LEDGER_STATUS_SET = new Set(['pending', 'confirmed', 'failed']);

const WORKER_RPCS = new Set([
  'worker_ingest_inbound_message',
  'worker_record_outbound_message',
  'worker_get_ai_context',
  'worker_check_control_mode',
  'reserve_ai_reply_quota',
  'confirm_ai_reply_quota',
  'release_ai_reply_quota',
  'worker_upsert_memories',
  'worker_log_execution',
  'worker_update_wa_status',
  'worker_get_catalog_context',
  'worker_get_group_config',
  'worker_ingest_audio_message',
  'worker_update_voice_result',
  'worker_set_conversation_context',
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
]);



export interface SimulatorTables {
  profiles: SimulatorRow[];
  plans: SimulatorRow[];
  workspaces: SimulatorRow[];
  workspace_members: SimulatorRow[];
  subscriptions: SimulatorRow[];
  ai_credentials: SimulatorRow[];
  agents: SimulatorRow[];
  whatsapp_connections: SimulatorRow[];
  whatsapp_group_configs: SimulatorRow[];
  whatsapp_channel_configs: SimulatorRow[];
  agent_knowledge_sources: SimulatorRow[];
  agent_knowledge_chunks: SimulatorRow[];
  contacts: SimulatorRow[];
  conversations: SimulatorRow[];
  messages: SimulatorRow[];
  contact_memories: SimulatorRow[];
  conversation_memories: SimulatorRow[];
  human_handoffs: SimulatorRow[];
  execution_logs: SimulatorRow[];
  audit_logs: SimulatorRow[];
  daily_conversation_claims: SimulatorRow[];
  quota_reply_reservations: SimulatorRow[];
  app_commercial_settings: SimulatorRow[];
  products: SimulatorRow[];
  product_variants: SimulatorRow[];
  store_settings: SimulatorRow[];
  store_orders: SimulatorRow[];
  store_order_items: SimulatorRow[];
  automation_processes: SimulatorRow[];
  automation_executions: SimulatorRow[];
  pending_wait_contexts: SimulatorRow[];
  automation_approvals: SimulatorRow[];
  internal_tasks: SimulatorRow[];
  automation_execution_events: SimulatorRow[];
  automation_action_ledger: SimulatorRow[];
  agent_conversations: SimulatorRow[];
  agent_messages: SimulatorRow[];
  agent_permissions: SimulatorRow[];
  agent_memory: SimulatorRow[];
  agent_delegations: SimulatorRow[];
}

type TableName = keyof SimulatorTables;

const PUBLIC_ANON_READABLE_TABLES = new Set<TableName>([
  'plans',
  'products',
  'product_variants',
  'store_settings',
]);

interface JoinSpec {
  outputKey: string;
  relation: string;
  columns: string;
}

function createEmptyTables(): SimulatorTables {
  return {
    profiles: [],
    plans: [
      {
        id: 'plan-free-default',
        slug: 'free',
        name_fr: 'Gratuit',
        name_en: 'Free',
        max_agents: 1,
        max_connections: 1,
        max_knowledge_docs: 3,
        max_daily_new_conversations: 20,
        max_daily_bot_replies_per_conv: 20,
        history_retention_days: 7,
        has_watermark: true,
        allowed_knowledge_types: ['faq', 'txt'],
        capabilities: { voice_message_understanding: false, ecommerce_store: false },
        is_active: true,
      },
      {
        id: 'plan-commerce-default',
        slug: 'commerce',
        name_fr: 'Commerce',
        name_en: 'Commerce',
        max_agents: 10,
        max_connections: 10,
        max_knowledge_docs: 100,
        max_daily_new_conversations: 1000,
        max_daily_bot_replies_per_conv: 500,
        history_retention_days: 365,
        has_watermark: false,
        allowed_knowledge_types: ['faq', 'pdf', 'txt', 'url'],
        capabilities: { voice_message_understanding: true, ecommerce_store: true },
        is_active: true,
      },
    ],
    workspaces: [],
    workspace_members: [],
    subscriptions: [],
    ai_credentials: [],
    agents: [],
    whatsapp_connections: [],
    whatsapp_group_configs: [],
    whatsapp_channel_configs: [],
    agent_knowledge_sources: [],
    agent_knowledge_chunks: [],
    contacts: [],
    conversations: [],
    messages: [],
    contact_memories: [],
    conversation_memories: [],
    human_handoffs: [],
    execution_logs: [],
    audit_logs: [],
    daily_conversation_claims: [],
    quota_reply_reservations: [],
    app_commercial_settings: [],
    products: [],
    product_variants: [],
    store_settings: [],
    store_orders: [],
    store_order_items: [],
    automation_processes: [],
    automation_executions: [],
    pending_wait_contexts: [],
    automation_approvals: [],
    internal_tasks: [],
    automation_execution_events: [],
    automation_action_ledger: [],
    agent_conversations: [],
    agent_messages: [],
    agent_permissions: [],
    agent_memory: [],
    agent_delegations: [],
  };
}

function deepClone<T>(val: T): T {
  return structuredClone(val);
}

function normalizePhoneDigits(phone: string | null | undefined): string {
  if (!phone) return '';
  return String(phone).replace(/@.*$/, '').replace(/:\d+$/, '').replace(/\D/g, '');
}

function getDoualaDate(d: Date): string {
  // Africa/Douala is UTC+1 year-round (WAT)
  const wat = new Date(d.getTime() + 3600_000);
  return wat.toISOString().slice(0, 10);
}

function parseEpochMs(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isNaN(ms) ? null : ms;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  const ms = Date.parse(String(value));
  return Number.isNaN(ms) ? null : ms;
}

function splitTopLevelCommas(input: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const ch of input) {
    if (ch === '(') depth += 1;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    if (ch === ',' && depth === 0) {
      if (current.trim()) parts.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function parseSelectClause(selectStr?: string): { fields: string[] | '*'; joins: JoinSpec[] } {
  if (!selectStr || selectStr.trim() === '*') {
    return { fields: '*', joins: [] };
  }
  const tokens = splitTopLevelCommas(selectStr);
  const fields: string[] = [];
  const joins: JoinSpec[] = [];
  let includeAll = false;

  for (const token of tokens) {
    const joinMatch = /^(?:([a-zA-Z0-9_]+):)?([a-zA-Z0-9_]+)(?:![a-zA-Z0-9_]+)?\(([\s\S]*)\)$/.exec(token);
    if (joinMatch) {
      joins.push({
        outputKey: joinMatch[1] || joinMatch[2],
        relation: joinMatch[2],
        columns: joinMatch[3].trim() || '*',
      });
    } else if (token === '*') {
      includeAll = true;
    } else {
      fields.push(token);
    }
  }

  return { fields: includeAll ? '*' : fields, joins };
}

function parsePostgrestValue(raw: string): any {
  if (raw === 'null') return null;
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  if (/^-?\d+(\.\d+)?$/.test(raw)) return Number(raw);
  return raw.replace(/^"(.*)"$/, '$1');
}

function makeRlsError(table: string, op: string): SimulatorError {
  return {
    code: '42501',
    message: `new row violates row-level security policy for table "${table}" (${op})`,
    details: null,
    hint: null,
  };
}

function makeUniqueError(constraint: string, detail?: string): SimulatorError {
  return {
    code: '23505',
    message: `duplicate key value violates unique constraint "${constraint}"`,
    details: detail ?? null,
    hint: null,
  };
}

function makeCheckError(constraint: string, detail?: string): SimulatorError {
  return {
    code: '23514',
    message: `new row for relation violates check constraint "${constraint}"`,
    details: detail ?? null,
    hint: null,
  };
}

type FilterPredicate = (row: SimulatorRow) => boolean;

class SimulatorQueryBuilder implements PromiseLike<SimulatorResult<any>> {
  private op: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select';
  private selectClause = '*';
  private selectOpts: { count?: 'exact' | 'planned' | 'estimated'; head?: boolean } = {};
  private payload: SimulatorRow | SimulatorRow[] | null = null;
  private upsertOpts: { onConflict?: string } = {};
  private filters: FilterPredicate[] = [];
  private orderBys: Array<{ col: string; ascending: boolean; nullsFirst?: boolean }> = [];
  private limitCount: number | null = null;
  private rangeSlice: [number, number] | null = null;
  private singleMode: 'none' | 'single' | 'maybeSingle' = 'none';
  private returnSelected = false;

  constructor(
    private readonly sim: SupabaseSimulator,
    private readonly table: string,
    private readonly auth: SimulatorAuthContext
  ) {}

  select(
    columns = '*',
    opts?: { count?: 'exact' | 'planned' | 'estimated'; head?: boolean }
  ): this {
    if (this.op === 'select') {
      this.selectClause = columns;
      if (opts) this.selectOpts = opts;
    } else {
      this.returnSelected = true;
      this.selectClause = columns;
    }
    return this;
  }

  insert(rows: SimulatorRow | SimulatorRow[]): this {
    this.op = 'insert';
    this.payload = rows;
    return this;
  }

  update(patch: SimulatorRow): this {
    this.op = 'update';
    this.payload = patch;
    return this;
  }

  upsert(rows: SimulatorRow | SimulatorRow[], opts?: { onConflict?: string }): this {
    this.op = 'upsert';
    this.payload = rows;
    if (opts) this.upsertOpts = opts;
    return this;
  }

  delete(): this {
    this.op = 'delete';
    return this;
  }

  eq(col: string, val: any): this {
    this.filters.push((row) => row[col] === val);
    return this;
  }

  neq(col: string, val: any): this {
    this.filters.push((row) => row[col] !== val);
    return this;
  }

  in(col: string, values: any[]): this {
    const set = new Set(values);
    this.filters.push((row) => set.has(row[col]));
    return this;
  }

  is(col: string, val: null | boolean): this {
    this.filters.push((row) => (val === null ? row[col] === null || row[col] === undefined : row[col] === val));
    return this;
  }

  lt(col: string, val: any): this {
    this.filters.push((row) => row[col] !== null && row[col] !== undefined && row[col] < val);
    return this;
  }

  lte(col: string, val: any): this {
    this.filters.push((row) => row[col] !== null && row[col] !== undefined && row[col] <= val);
    return this;
  }

  gt(col: string, val: any): this {
    this.filters.push((row) => row[col] !== null && row[col] !== undefined && row[col] > val);
    return this;
  }

  gte(col: string, val: any): this {
    this.filters.push((row) => row[col] !== null && row[col] !== undefined && row[col] >= val);
    return this;
  }

  ilike(col: string, pattern: string): this {
    const escaped = pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.');
    const regex = new RegExp(`^${escaped}$`, 'is');
    this.filters.push((row) => typeof row[col] === 'string' && regex.test(row[col]));
    return this;
  }

  like(col: string, pattern: string): this {
    const escaped = pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.');
    const regex = new RegExp(`^${escaped}$`, 's');
    this.filters.push((row) => typeof row[col] === 'string' && regex.test(row[col]));
    return this;
  }

  contains(col: string, val: any): this {
    this.filters.push((row) => {
      const target = row[col];
      if (Array.isArray(target) && Array.isArray(val)) {
        return val.every((item) => target.includes(item));
      }
      if (target && typeof target === 'object' && val && typeof val === 'object') {
        return Object.entries(val).every(([k, v]) => target[k] === v);
      }
      return false;
    });
    return this;
  }

  or(expr: string): this {
    const clauses = splitTopLevelCommas(expr);
    const pred = (row: SimulatorRow): boolean =>
      clauses.some((clause) => this.evalOrClause(row, clause));
    this.filters.push(pred);
    return this;
  }

  private evalOrClause(row: SimulatorRow, clause: string): boolean {
    const trimmed = clause.trim();
    if (trimmed.startsWith('not.')) {
      return !this.evalOrClause(row, trimmed.slice(4));
    }
    const andMatch = /^and\(([\s\S]*)\)$/.exec(trimmed);
    if (andMatch) {
      return splitTopLevelCommas(andMatch[1]).every((sub) => this.evalOrClause(row, sub));
    }
    const orMatch = /^or\(([\s\S]*)\)$/.exec(trimmed);
    if (orMatch) {
      return splitTopLevelCommas(orMatch[1]).some((sub) => this.evalOrClause(row, sub));
    }
    const parts = trimmed.split('.');
    if (parts.length < 3) return false;
    const col = parts[0];
    const op = parts[1];
    if (op === 'not' && parts.length >= 4) {
      return !this.evalOrClause(row, `${col}.${parts.slice(2).join('.')}`);
    }
    const rawVal = parts.slice(2).join('.');
    const val = parsePostgrestValue(rawVal);
    switch (op) {
      case 'eq':
        return row[col] === val;
      case 'neq':
        return row[col] !== val;
      case 'is':
        return val === null ? row[col] == null : row[col] === val;
      case 'lt':
        return row[col] != null && row[col] < val;
      case 'lte':
        return row[col] != null && row[col] <= val;
      case 'gt':
        return row[col] != null && row[col] > val;
      case 'gte':
        return row[col] != null && row[col] >= val;
      case 'in': {
        const inner = rawVal.startsWith('(') && rawVal.endsWith(')') ? rawVal.slice(1, -1) : rawVal;
        const items = splitTopLevelCommas(inner).map((item) => parsePostgrestValue(item));
        return items.includes(row[col]);
      }
      case 'like': {
        const escaped = String(val)
          .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
          .replace(/%/g, '.*')
          .replace(/_/g, '.');
        return typeof row[col] === 'string' && new RegExp(`^${escaped}$`, 's').test(row[col]);
      }
      case 'ilike': {
        const escaped = String(val)
          .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
          .replace(/%/g, '.*')
          .replace(/_/g, '.');
        return typeof row[col] === 'string' && new RegExp(`^${escaped}$`, 'is').test(row[col]);
      }
      default:
        return false;
    }
  }

  order(col: string, opts?: { ascending?: boolean; nullsFirst?: boolean }): this {
    this.orderBys.push({
      col,
      ascending: opts?.ascending ?? true,
      nullsFirst: opts?.nullsFirst,
    });
    return this;
  }

  limit(n: number): this {
    this.limitCount = n;
    return this;
  }

  range(from: number, to: number): this {
    this.rangeSlice = [from, to];
    return this;
  }

  single(): this {
    this.singleMode = 'single';
    return this;
  }

  maybeSingle(): this {
    this.singleMode = 'maybeSingle';
    return this;
  }

  async execute(): Promise<SimulatorResult<any>> {
    return this.sim.executeQuery({
      table: this.table,
      auth: this.auth,
      op: this.op,
      selectClause: this.selectClause,
      selectOpts: this.selectOpts,
      payload: this.payload,
      upsertOpts: this.upsertOpts,
      filters: this.filters,
      orderBys: this.orderBys,
      limitCount: this.limitCount,
      rangeSlice: this.rangeSlice,
      singleMode: this.singleMode,
      returnSelected: this.returnSelected,
    });
  }

  then<TResult1 = SimulatorResult<any>, TResult2 = never>(
    onfulfilled?: ((value: SimulatorResult<any>) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }
}

export interface SimulatorClient {
  auth: {
    getUser: () => Promise<{
      data: { user: { id: string; email: string; user_metadata: Record<string, unknown> } | null };
      error: SimulatorError | null;
    }>;
  };
  from: (table: string) => SimulatorQueryBuilder;
  rpc: (fnName: string, params?: Record<string, any>) => Promise<SimulatorResult<any>>;
  channel: (name: string) => {
    on: (..._args: any[]) => any;
    subscribe: (cb?: (status: string) => void) => any;
    unsubscribe: () => Promise<'ok'>;
  };
  removeChannel: (_channel: any) => Promise<'ok'>;
}

export class SupabaseSimulator {
  private tables: SimulatorTables = createEmptyTables();
  private lockedJobIds: Set<string> = new Set();
  private workerSecret: string;
  private serviceRoleKey: string;
  private clock: () => Date;
  private virtualOffsetMs = 0;

  constructor(options?: SupabaseSimulatorOptions) {
    this.workerSecret = options?.workerSecret ?? DEFAULT_SIMULATOR_WORKER_SECRET;
    this.serviceRoleKey = options?.serviceRoleKey ?? DEFAULT_SIMULATOR_SERVICE_ROLE_KEY;
    this.clock = options?.now ?? (() => new Date(Date.now() + this.virtualOffsetMs));
  }

  public now(): Date {
    return this.clock();
  }

  public nowIso(): string {
    return this.now().toISOString();
  }

  public setClock(fn: () => Date): void {
    this.clock = fn;
  }

  public advanceTimeMs(ms: number): void {
    this.virtualOffsetMs += ms;
  }

  public getWorkerSecret(): string {
    return this.workerSecret;
  }

  public setWorkerSecret(secret: string): void {
    this.workerSecret = secret;
  }

  public reset(): void {
    this.tables = createEmptyTables();
    this.lockedJobIds.clear();
    this.virtualOffsetMs = 0;
  }

  public snapshot(): SimulatorTables {
    return deepClone(this.tables);
  }

  public seed(partial: Partial<SimulatorTables>): void {
    for (const [key, rows] of Object.entries(partial)) {
      if (!rows) continue;
      const tableKey = key as TableName;
      if (!this.tables[tableKey]) {
        throw new Error(`Unknown simulator table in seed(): ${key}`);
      }
      for (const row of rows) {
        const prepared = this.prepareRowForInsert(tableKey, row);
        this.validateRowConstraints(tableKey, prepared);
        this.tables[tableKey].push(prepared);
      }
    }
  }

  public releaseJobLock(jobId: string): void {
    this.lockedJobIds.delete(jobId);
  }

  public releaseAllJobLocks(): void {
    this.lockedJobIds.clear();
  }

  public getLockedJobIds(): string[] {
    return Array.from(this.lockedJobIds);
  }

  public asWorker(opts?: { isServiceRole?: boolean }): SimulatorClient {
    return this.buildClient({
      mode: 'worker',
      isServiceRole: opts?.isServiceRole ?? false,
    });
  }

  public asWorkerClient(opts?: { isServiceRole?: boolean }): SimulatorClient {
    return this.asWorker(opts);
  }

  public asUser(
    userId: string,
    opts?: { email?: string; userMetadata?: Record<string, unknown> }
  ): SimulatorClient {
    const profile = this.tables.profiles.find((p) => p.id === userId);
    return this.buildClient({
      mode: 'user',
      userId,
      email: opts?.email ?? profile?.email ?? `${userId}@test.local`,
      userMetadata: opts?.userMetadata ?? {},
    });
  }

  public asUserClient(
    userId: string,
    opts?: { email?: string; userMetadata?: Record<string, unknown> }
  ): SimulatorClient {
    return this.asUser(userId, opts);
  }

  public asAnon(): SimulatorClient {
    return this.buildClient({ mode: 'anon' });
  }

  public asAnonClient(): SimulatorClient {
    return this.asAnon();
  }

  public asServiceRole(): SimulatorClient {
    return this.buildClient({ mode: 'service_role', isServiceRole: true });
  }

  public asServiceRoleClient(): SimulatorClient {
    return this.asServiceRole();
  }

  private buildClient(auth: SimulatorAuthContext): SimulatorClient {
    const sim = this;
    return {
      auth: {
        getUser: async () => {
          if (auth.mode === 'user' && auth.userId) {
            return {
              data: {
                user: {
                  id: auth.userId,
                  email: auth.email || '',
                  user_metadata: auth.userMetadata || {},
                },
              },
              error: null,
            };
          }
          return { data: { user: null }, error: null };
        },
      },
      from: (table: string) => new SimulatorQueryBuilder(sim, table, auth),
      rpc: (fnName: string, params?: Record<string, any>) => sim.executeRpc(fnName, params ?? {}, auth),
      channel: (_name: string) => {
        const ch = {
          on: () => ch,
          subscribe: (cb?: (status: string) => void) => {
            cb?.('SUBSCRIBED');
            return ch;
          },
          unsubscribe: async () => 'ok' as const,
        };
        return ch;
      },
      removeChannel: async () => 'ok' as const,
    };
  }

  public async handleRestOrRpc(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const url = new URL(urlStr);
    const headers = new Headers(init?.headers);
    const authHeader = headers.get('authorization') || '';
    const bearer = authHeader.replace(/^Bearer\s+/i, '').trim();

    let client: SimulatorClient;
    if (bearer === this.serviceRoleKey) {
      client = this.asServiceRole();
    } else if (bearer.startsWith('user:')) {
      client = this.asUser(bearer.slice('user:'.length));
    } else {
      client = this.asAnon();
    }

    if (url.pathname.startsWith('/auth/v1/user')) {
      const res = await client.auth.getUser();
      if (!res.data.user) {
        return new Response(JSON.stringify({ message: 'Invalid JWT' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify(res.data.user), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const rpcPrefix = '/rest/v1/rpc/';
    if (url.pathname.startsWith(rpcPrefix)) {
      const fnName = url.pathname.slice(rpcPrefix.length);
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      const result = await client.rpc(fnName, body);
      if (result.error) {
        const status = result.error.code === 'P0001' || result.error.code === '42501' ? 403 : 400;
        return new Response(JSON.stringify(result.error), {
          status,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify(result.data), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const tablePrefix = '/rest/v1/';
    if (url.pathname.startsWith(tablePrefix)) {
      const table = url.pathname.slice(tablePrefix.length);
      const method = (init?.method || 'GET').toUpperCase();
      const selectParam = url.searchParams.get('select') || '*';
      let qb = client.from(table);

      if (method === 'GET') {
        qb = qb.select(selectParam);
      } else if (method === 'POST') {
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        const prefer = (headers.get('prefer') || '').toLowerCase();
        if (prefer.includes('resolution=merge-duplicates')) {
          const onConflict = url.searchParams.get('on_conflict') || undefined;
          qb = qb.upsert(body, onConflict ? { onConflict } : undefined).select(selectParam);
        } else {
          qb = qb.insert(body).select(selectParam);
        }
      } else if (method === 'PATCH') {
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        qb = qb.update(body).select(selectParam);
      } else if (method === 'DELETE') {
        qb = qb.delete().select(selectParam);
      }

      for (const [key, val] of url.searchParams.entries()) {
        if (['select', 'order', 'limit', 'offset', 'on_conflict'].includes(key)) continue;
        const dotIdx = val.indexOf('.');
        if (dotIdx === -1) continue;
        const op = val.slice(0, dotIdx);
        const raw = val.slice(dotIdx + 1);
        const parsed = parsePostgrestValue(raw);
        if (op === 'eq') qb = qb.eq(key, parsed);
        else if (op === 'neq') qb = qb.neq(key, parsed);
        else if (op === 'is') qb = qb.is(key, parsed);
        else if (op === 'lt') qb = qb.lt(key, parsed);
        else if (op === 'lte') qb = qb.lte(key, parsed);
        else if (op === 'gt') qb = qb.gt(key, parsed);
        else if (op === 'gte') qb = qb.gte(key, parsed);
      }

      const orderParam = url.searchParams.get('order');
      if (orderParam) {
        const [col, dir] = orderParam.split('.');
        qb = qb.order(col, { ascending: dir !== 'desc' });
      }
      const limitParam = url.searchParams.get('limit');
      if (limitParam) {
        qb = qb.limit(Number(limitParam));
      }

      const result = await qb;
      if (result.error) {
        const status =
          result.error.code === '42501' ? 403 : result.error.code === '23505' ? 409 : 400;
        return new Response(JSON.stringify(result.error), {
          status,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify(result.data), {
        status: method === 'POST' ? 201 : 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ message: `Unhandled simulator URL: ${urlStr}` }), {
      status: 404,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  private isSuperAdmin(userId?: string): boolean {
    if (!userId) return false;
    return Boolean(this.tables.profiles.find((p) => p.id === userId)?.is_super_admin);
  }

  private isWorkspaceMember(userId: string, workspaceId: string): boolean {
    return this.tables.workspace_members.some(
      (m) => m.workspace_id === workspaceId && m.user_id === userId
    );
  }

  private getMemberRole(userId: string, workspaceId: string): string | null {
    return (
      this.tables.workspace_members.find(
        (m) => m.workspace_id === workspaceId && m.user_id === userId
      )?.role ?? null
    );
  }

  private resolveWorkspaceIdForRow(table: TableName, row: SimulatorRow): string | null {
    if (table === 'workspaces') return row.id ?? null;
    if (typeof row.workspace_id === 'string') return row.workspace_id;
    if (table === 'conversations' && row.agent_id) {
      return this.tables.agents.find((a) => a.id === row.agent_id)?.workspace_id ?? null;
    }
    if (table === 'messages' && row.conversation_id) {
      const conv = this.tables.conversations.find((c) => c.id === row.conversation_id);
      if (conv) return this.tables.agents.find((a) => a.id === conv.agent_id)?.workspace_id ?? null;
    }
    if (table === 'contact_memories' && row.contact_id) {
      return this.tables.contacts.find((c) => c.id === row.contact_id)?.workspace_id ?? null;
    }
    if (table === 'conversation_memories' && row.conversation_id) {
      const conv = this.tables.conversations.find((c) => c.id === row.conversation_id);
      if (conv) return this.tables.agents.find((a) => a.id === conv.agent_id)?.workspace_id ?? null;
    }
    if ((table === 'agent_knowledge_sources' || table === 'agent_knowledge_chunks') && row.agent_id) {
      return this.tables.agents.find((a) => a.id === row.agent_id)?.workspace_id ?? null;
    }
    if (table === 'store_order_items' && row.order_id) {
      return this.tables.store_orders.find((o) => o.id === row.order_id)?.workspace_id ?? null;
    }
    return null;
  }

  private canReadRow(table: TableName, row: SimulatorRow, auth: SimulatorAuthContext): boolean {
    if (auth.mode === 'service_role' || auth.isServiceRole) return true;
    if (auth.mode === 'anon' || auth.mode === 'worker') {
      if (!PUBLIC_ANON_READABLE_TABLES.has(table)) return false;
      if (table === 'plans' || table === 'products' || table === 'product_variants') {
        return row.is_active !== false;
      }
      return true;
    }
    const userId = auth.userId;
    if (!userId) return false;
    if (this.isSuperAdmin(userId)) return true;

    if (table === 'plans') return row.is_active !== false;
    if (table === 'profiles') return row.id === userId;
    if (table === 'store_settings') return true;
    if ((table === 'products' || table === 'product_variants') && row.is_active !== false) {
      return true;
    }

    const wsId = this.resolveWorkspaceIdForRow(table, row);
    if (!wsId) return false;
    return this.isWorkspaceMember(userId, wsId);
  }

  private canWriteRow(
    table: TableName,
    row: SimulatorRow,
    auth: SimulatorAuthContext,
    op: 'insert' | 'update' | 'delete'
  ): boolean {
    if (auth.mode === 'service_role' || auth.isServiceRole) return true;
    if (auth.mode === 'anon' || auth.mode === 'worker') return false;

    const userId = auth.userId;
    if (!userId) return false;
    if (this.isSuperAdmin(userId)) return true;

    if (table === 'profiles') {
      return op === 'update' && row.id === userId;
    }
    if (table === 'workspaces') {
      if (op === 'insert') return row.owner_id === userId;
      return row.owner_id === userId;
    }
    if (table === 'workspace_members') {
      if (op === 'insert') {
        const ws = this.tables.workspaces.find((w) => w.id === row.workspace_id);
        return Boolean(ws && ws.owner_id === userId && row.user_id === userId && row.role === 'owner');
      }
      const role = this.getMemberRole(userId, row.workspace_id);
      return role === 'owner' || role === 'admin';
    }

    const wsId = this.resolveWorkspaceIdForRow(table, row);
    if (!wsId || !this.isWorkspaceMember(userId, wsId)) return false;

    if (table === 'automation_approvals' && (op === 'update' || op === 'delete')) {
      const role = this.getMemberRole(userId, wsId);
      return role === 'owner' || role === 'admin';
    }

    return true;
  }

  private prepareRowForInsert(table: TableName, input: SimulatorRow): SimulatorRow {
    const now = this.nowIso();
    const row: SimulatorRow = { ...deepClone(input) };
    if (!row.id) row.id = crypto.randomUUID();
    if (!('created_at' in row)) row.created_at = now;
    if (
      [
        'profiles',
        'workspaces',
        'ai_credentials',
        'agents',
        'whatsapp_connections',
        'contacts',
        'conversations',
        'products',
        'product_variants',
        'store_orders',
        'automation_processes',
        'automation_executions',
        'pending_wait_contexts',
        'automation_approvals',
        'internal_tasks',
        'automation_action_ledger',
      ].includes(table) &&
      !('updated_at' in row)
    ) {
      row.updated_at = now;
    }
    if (table === 'profiles' && !('account_status' in row)) {
      row.account_status = 'active';
    }
    if (table === 'workspaces' && !('status' in row)) {
      row.status = 'active';
    }
    if (table === 'conversations') {
      if (!('control_mode' in row)) row.control_mode = 'ai_active';
      if (!('unread_count' in row)) row.unread_count = 0;
      if (!('last_message_at' in row)) row.last_message_at = now;
    }
    if (table === 'messages') {
      if (!('message_type' in row)) row.message_type = 'text';
      if (!('delivery_status' in row)) row.delivery_status = 'received';
    }
    return row;
  }

  private validateRowConstraints(table: TableName, row: SimulatorRow, ignoreId?: string): void {
    const existing = this.tables[table];

    // Check constraints
    if (table === 'workspace_members' && row.role && !WORKSPACE_MEMBER_ROLE_SET.has(row.role)) {
      throw makeCheckError('workspace_members_role_check', `Invalid role: ${row.role}`);
    }
    if (table === 'automation_executions' && row.status && !EXECUTION_STATUS_SET.has(row.status)) {
      throw makeCheckError('automation_executions_status_check', `Invalid status: ${row.status}`);
    }
    if (
      table === 'pending_wait_contexts' &&
      row.expected_contact_role &&
      !INTERLOCUTOR_ROLE_SET.has(row.expected_contact_role)
    ) {
      throw makeCheckError(
        'pending_wait_contexts_role_check',
        `Invalid expected_contact_role: ${row.expected_contact_role}`
      );
    }
    if (table === 'automation_approvals' && row.status && !APPROVAL_STATUS_SET.has(row.status)) {
      throw makeCheckError('automation_approvals_status_check', `Invalid approval status: ${row.status}`);
    }
    if (table === 'pending_wait_contexts' && row.status && !PENDING_WAIT_STATUS_SET.has(row.status)) {
      throw makeCheckError('pending_wait_contexts_status_check', `Invalid wait status: ${row.status}`);
    }
    if (table === 'automation_action_ledger' && row.status && !ACTION_LEDGER_STATUS_SET.has(row.status)) {
      throw makeCheckError('automation_action_ledger_status_check', `Invalid ledger status: ${row.status}`);
    }
    if (table === 'products') {
      if (typeof row.base_price_xaf === 'number' && row.base_price_xaf < 0) {
        throw makeCheckError('products_base_price_xaf_check');
      }
      if (typeof row.stock_quantity === 'number' && row.stock_quantity < 0) {
        throw makeCheckError('products_stock_quantity_check');
      }
    }

    // Unique constraints
    const conflict = (pred: (r: SimulatorRow) => boolean) =>
      existing.some((r) => r.id !== ignoreId && pred(r));

    if (conflict((r) => r.id === row.id)) {
      throw makeUniqueError(`${table}_pkey`, `id=${row.id}`);
    }
    if (table === 'workspaces' && row.slug && conflict((r) => r.slug === row.slug)) {
      throw makeUniqueError('workspaces_slug_key');
    }
    if (
      table === 'workspace_members' &&
      conflict((r) => r.workspace_id === row.workspace_id && r.user_id === row.user_id)
    ) {
      throw makeUniqueError('workspace_members_workspace_id_user_id_key');
    }
    if (
      table === 'contacts' &&
      conflict((r) => r.workspace_id === row.workspace_id && r.phone_number === row.phone_number)
    ) {
      throw makeUniqueError('contacts_workspace_id_phone_number_key');
    }
    if (
      table === 'conversations' &&
      conflict((r) => r.agent_id === row.agent_id && r.contact_id === row.contact_id)
    ) {
      throw makeUniqueError('conversations_agent_id_contact_id_key');
    }
    if (
      table === 'messages' &&
      typeof row.wa_message_id === 'string' &&
      row.wa_message_id.length > 0 &&
      conflict((r) => r.wa_message_id === row.wa_message_id)
    ) {
      throw makeUniqueError('messages_wa_message_id_key');
    }
    if (
      table === 'quota_reply_reservations' &&
      row.idempotency_key &&
      conflict((r) => r.idempotency_key === row.idempotency_key)
    ) {
      throw makeUniqueError('quota_reply_reservations_idempotency_key_key');
    }
    if (
      table === 'products' &&
      row.slug &&
      conflict((r) => r.workspace_id === row.workspace_id && r.slug === row.slug)
    ) {
      throw makeUniqueError('products_workspace_id_slug_key');
    }
    if (table === 'store_orders' && row.order_number && conflict((r) => r.order_number === row.order_number)) {
      throw makeUniqueError('store_orders_order_number_key');
    }
    if (
      table === 'automation_action_ledger' &&
      row.idempotency_key &&
      conflict(
        (r) =>
          r.workspace_id === row.workspace_id &&
          r.execution_id === row.execution_id &&
          r.idempotency_key === row.idempotency_key
      )
    ) {
      throw makeUniqueError('uq_automation_action_ledger_ws_exec_key');
    }
  }

  private projectRow(table: TableName, row: SimulatorRow, selectClause: string, auth: SimulatorAuthContext): SimulatorRow {
    const { fields, joins } = parseSelectClause(selectClause);
    let projected: SimulatorRow;
    if (fields === '*') {
      projected = deepClone(row);
    } else {
      projected = {};
      for (const f of fields) {
        projected[f] = row[f] !== undefined ? deepClone(row[f]) : null;
      }
    }

    for (const join of joins) {
      const relTable = join.relation as TableName;
      if (!this.tables[relTable]) {
        projected[join.outputKey] = null;
        continue;
      }
      // Belongs-to FK lookup: singularized table name + _id, or explicit known FKs
      const fkCandidates = [
        `${join.relation.replace(/s$/, '')}_id`,
        `${join.relation}_id`,
        join.relation === 'ai_credentials' ? 'ai_credential_id' : '',
        join.relation === 'automation_processes' ? 'process_id' : '',
        join.relation === 'automation_executions' ? 'execution_id' : '',
      ].filter(Boolean);

      let matchedSingle: SimulatorRow | undefined;
      for (const fkCol of fkCandidates) {
        if (row[fkCol]) {
          matchedSingle = this.tables[relTable].find(
            (target) => target.id === row[fkCol] && this.canReadRow(relTable, target, auth)
          );
          if (matchedSingle) break;
        }
      }

      if (matchedSingle) {
        projected[join.outputKey] = this.projectRow(relTable, matchedSingle, join.columns, auth);
        continue;
      }

      // Has-many FK lookup from child table back to parent table
      const parentFkCandidates = [
        `${table.replace(/s$/, '')}_id`,
        table === 'automation_executions' ? 'execution_id' : '',
        table === 'automation_processes' ? 'process_id' : '',
      ].filter(Boolean);

      const children = this.tables[relTable].filter(
        (child) =>
          parentFkCandidates.some((fk) => child[fk] === row.id) &&
          this.canReadRow(relTable, child, auth)
      );

      if (fkCandidates.some((fk) => fk in row)) {
        projected[join.outputKey] = null;
      } else {
        projected[join.outputKey] = children.map((c) => this.projectRow(relTable, c, join.columns, auth));
      }
    }

    return projected;
  }

  public async executeQuery(params: {
    table: string;
    auth: SimulatorAuthContext;
    op: 'select' | 'insert' | 'update' | 'upsert' | 'delete';
    selectClause: string;
    selectOpts: { count?: 'exact' | 'planned' | 'estimated'; head?: boolean };
    payload: SimulatorRow | SimulatorRow[] | null;
    upsertOpts: { onConflict?: string };
    filters: FilterPredicate[];
    orderBys: Array<{ col: string; ascending: boolean; nullsFirst?: boolean }>;
    limitCount: number | null;
    rangeSlice: [number, number] | null;
    singleMode: 'none' | 'single' | 'maybeSingle';
    returnSelected: boolean;
  }): Promise<SimulatorResult<any>> {
    const tableName = params.table as TableName;
    if (!this.tables[tableName]) {
      return {
        data: null,
        error: { code: '42P01', message: `relation "public.${params.table}" does not exist` },
      };
    }

    const matchFilters = (row: SimulatorRow) => params.filters.every((fn) => fn(row));

    try {
      if (params.op === 'select') {
        let rows = this.tables[tableName].filter(
          (row) => this.canReadRow(tableName, row, params.auth) && matchFilters(row)
        );
        const totalCount = rows.length;

        for (let i = params.orderBys.length - 1; i >= 0; i--) {
          const { col, ascending } = params.orderBys[i];
          rows = [...rows].sort((a, b) => {
            const av = a[col];
            const bv = b[col];
            if (av === bv) return 0;
            if (av == null) return 1;
            if (bv == null) return -1;
            return (av < bv ? -1 : 1) * (ascending ? 1 : -1);
          });
        }

        if (params.rangeSlice) {
          rows = rows.slice(params.rangeSlice[0], params.rangeSlice[1] + 1);
        }
        if (params.limitCount !== null) {
          rows = rows.slice(0, params.limitCount);
        }

        if (params.selectOpts.head) {
          return { data: null, error: null, count: params.selectOpts.count ? totalCount : null };
        }

        const projected = rows.map((r) =>
          this.projectRow(tableName, r, params.selectClause, params.auth)
        );

        if (params.singleMode === 'single') {
          if (projected.length !== 1) {
            return {
              data: null,
              error: {
                code: 'PGRST116',
                message: `JSON object requested, multiple (or no) rows returned (${projected.length})`,
              },
            };
          }
          return { data: projected[0], error: null, count: params.selectOpts.count ? totalCount : null };
        }
        if (params.singleMode === 'maybeSingle') {
          if (projected.length > 1) {
            return {
              data: null,
              error: {
                code: 'PGRST116',
                message: `JSON object requested, multiple rows returned (${projected.length})`,
              },
            };
          }
          return {
            data: projected[0] ?? null,
            error: null,
            count: params.selectOpts.count ? totalCount : null,
          };
        }

        return { data: projected, error: null, count: params.selectOpts.count ? totalCount : null };
      }

      if (params.op === 'insert') {
        const incoming = Array.isArray(params.payload)
          ? params.payload
          : params.payload
            ? [params.payload]
            : [];
        const inserted: SimulatorRow[] = [];
        for (const item of incoming) {
          const prepared = this.prepareRowForInsert(tableName, item);
          if (!this.canWriteRow(tableName, prepared, params.auth, 'insert')) {
            return { data: null, error: makeRlsError(tableName, 'insert') };
          }
          this.validateRowConstraints(tableName, prepared);
          this.tables[tableName].push(prepared);
          inserted.push(prepared);
        }
        if (!params.returnSelected) {
          return { data: null, error: null };
        }
        const projected = inserted.map((r) =>
          this.projectRow(tableName, r, params.selectClause, params.auth)
        );
        if (params.singleMode === 'single') {
          return { data: projected[0] ?? null, error: projected[0] ? null : { code: 'PGRST116', message: 'No rows' } };
        }
        if (params.singleMode === 'maybeSingle') {
          return { data: projected[0] ?? null, error: null };
        }
        return { data: projected, error: null };
      }

      if (params.op === 'upsert') {
        const incoming = Array.isArray(params.payload)
          ? params.payload
          : params.payload
            ? [params.payload]
            : [];
        const conflictCols = (params.upsertOpts.onConflict || 'id')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        const affected: SimulatorRow[] = [];

        for (const item of incoming) {
          const existingIdx = this.tables[tableName].findIndex((r) =>
            conflictCols.every((c) => item[c] !== undefined && r[c] === item[c])
          );
          if (existingIdx >= 0) {
            const current = this.tables[tableName][existingIdx];
            if (
              !this.canReadRow(tableName, current, params.auth) ||
              !this.canWriteRow(tableName, current, params.auth, 'update')
            ) {
              return { data: null, error: makeRlsError(tableName, 'upsert') };
            }
            const updated: SimulatorRow = {
              ...current,
              ...deepClone(item),
              ...('updated_at' in current ? { updated_at: this.nowIso() } : {}),
            };
            if (!this.canWriteRow(tableName, updated, params.auth, 'update')) {
              return { data: null, error: makeRlsError(tableName, 'upsert') };
            }
            this.validateRowConstraints(tableName, updated, current.id);
            this.tables[tableName][existingIdx] = updated;
            affected.push(updated);
          } else {
            const prepared = this.prepareRowForInsert(tableName, item);
            if (!this.canWriteRow(tableName, prepared, params.auth, 'insert')) {
              return { data: null, error: makeRlsError(tableName, 'upsert') };
            }
            this.validateRowConstraints(tableName, prepared);
            this.tables[tableName].push(prepared);
            affected.push(prepared);
          }
        }
        if (!params.returnSelected) return { data: null, error: null };
        const projected = affected.map((r) =>
          this.projectRow(tableName, r, params.selectClause, params.auth)
        );
        if (params.singleMode === 'single' || params.singleMode === 'maybeSingle') {
          return { data: projected[0] ?? null, error: null };
        }
        return { data: projected, error: null };
      }

      if (params.op === 'update') {
        const patch = (params.payload || {}) as SimulatorRow;
        const targets = this.tables[tableName].filter(
          (r) => this.canReadRow(tableName, r, params.auth) && matchFilters(r)
        );
        const updatedRows: SimulatorRow[] = [];
        for (const target of targets) {
          if (!this.canWriteRow(tableName, target, params.auth, 'update')) {
            return { data: null, error: makeRlsError(tableName, 'update') };
          }
          const candidate: SimulatorRow = {
            ...target,
            ...deepClone(patch),
            ...('updated_at' in target ? { updated_at: this.nowIso() } : {}),
          };
          if (!this.canWriteRow(tableName, candidate, params.auth, 'update')) {
            return { data: null, error: makeRlsError(tableName, 'update') };
          }
          this.validateRowConstraints(tableName, candidate, target.id);
          const idx = this.tables[tableName].indexOf(target);
          this.tables[tableName][idx] = candidate;
          updatedRows.push(candidate);
        }
        if (!params.returnSelected) return { data: null, error: null };
        const projected = updatedRows.map((r) =>
          this.projectRow(tableName, r, params.selectClause, params.auth)
        );
        if (params.singleMode === 'single') {
          if (projected.length !== 1) {
            return { data: null, error: { code: 'PGRST116', message: 'Expected single row on update' } };
          }
          return { data: projected[0], error: null };
        }
        if (params.singleMode === 'maybeSingle') {
          return { data: projected[0] ?? null, error: null };
        }
        return { data: projected, error: null };
      }

      if (params.op === 'delete') {
        const toDelete = this.tables[tableName].filter(
          (r) => this.canReadRow(tableName, r, params.auth) && matchFilters(r)
        );
        for (const row of toDelete) {
          if (!this.canWriteRow(tableName, row, params.auth, 'delete')) {
            return { data: null, error: makeRlsError(tableName, 'delete') };
          }
        }
        const deleteSet = new Set(toDelete);
        this.tables[tableName] = this.tables[tableName].filter((r) => !deleteSet.has(r));
        if (!params.returnSelected) return { data: null, error: null };
        return {
          data: toDelete.map((r) => this.projectRow(tableName, r, params.selectClause, params.auth)),
          error: null,
        };
      }

      return { data: null, error: null };
    } catch (err: any) {
      if (err && typeof err === 'object' && 'code' in err && 'message' in err) {
        return { data: null, error: err as SimulatorError };
      }
      return {
        data: null,
        error: { code: 'XX000', message: err?.message || String(err) },
      };
    }
  }

  private isAuthorizedWorker(secret: unknown, auth: SimulatorAuthContext): boolean {
    if (auth.mode === 'service_role' || auth.isServiceRole) return true;
    if (typeof secret !== 'string') return false;
    const trimmed = secret.trim();
    if (trimmed.length < 16) return false;
    return trimmed === this.workerSecret;
  }

  public async executeRpc(
    fnName: string,
    params: Record<string, any>,
    auth: SimulatorAuthContext
  ): Promise<SimulatorResult<any>> {
    if (WORKER_RPCS.has(fnName) && !this.isAuthorizedWorker(params.p_worker_secret, auth)) {
      return {
        data: null,
        error: { code: 'P0001', message: 'Unauthorized worker access' },
      };
    }

    try {
      switch (fnName) {
        case 'worker_ingest_inbound_message':
          return { data: this.rpcWorkerIngestInboundMessage(params), error: null };
        case 'worker_record_outbound_message':
          return { data: this.rpcWorkerRecordOutboundMessage(params), error: null };
        case 'worker_get_ai_context':
          return { data: this.rpcWorkerGetAiContext(params), error: null };
        case 'worker_check_control_mode':
          return { data: this.rpcWorkerCheckControlMode(params), error: null };
        case 'reserve_ai_reply_quota':
          return { data: this.rpcReserveAiReplyQuota(params), error: null };
        case 'confirm_ai_reply_quota':
          return { data: this.rpcConfirmAiReplyQuota(params), error: null };
        case 'release_ai_reply_quota':
          return { data: this.rpcReleaseAiReplyQuota(params), error: null };
        case 'worker_upsert_memories':
          return { data: this.rpcWorkerUpsertMemories(params), error: null };
        case 'worker_log_execution':
          return { data: this.rpcWorkerLogExecution(params), error: null };
        case 'worker_update_wa_status':
          return { data: this.rpcWorkerUpdateWaStatus(params), error: null };
        case 'worker_get_catalog_context':
          return { data: this.rpcWorkerGetCatalogContext(params), error: null };
        case 'worker_get_group_config':
          return { data: this.rpcWorkerGetGroupConfig(params), error: null };
        case 'worker_ingest_audio_message':
          return { data: this.rpcWorkerIngestAudioMessage(params), error: null };
        case 'worker_update_voice_result':
          return { data: this.rpcWorkerUpdateVoiceResult(params), error: null };
        case 'worker_set_conversation_context':
          return { data: this.rpcWorkerSetConversationContext(params), error: null };
        case 'get_workspace_quota_snapshot':
          return this.rpcGetWorkspaceQuotaSnapshot(params, auth);
        case 'bootstrap_user_workspace':
          return this.rpcBootstrapUserWorkspace(params, auth);
        case 'update_store_order_status':
          return this.rpcUpdateStoreOrderStatus(params, auth);

        // Automation Engine RPCs (PROJECT.md § Interface Contracts #2)
        case 'worker_get_automation_context':
          return { data: this.rpcWorkerGetAutomationContext(params), error: null };
        case 'worker_create_automation_execution':
          return { data: this.rpcWorkerCreateAutomationExecution(params), error: null };
        case 'worker_transition_execution':
          return { data: this.rpcWorkerTransitionExecution(params), error: null };
        case 'worker_claim_action_idempotency':
          return { data: this.rpcWorkerClaimActionIdempotency(params), error: null };
        case 'worker_complete_action_idempotency':
          return { data: this.rpcWorkerCompleteActionIdempotency(params), error: null };
        case 'worker_create_wait_context':
          return { data: this.rpcWorkerCreateWaitContext(params), error: null };
        case 'worker_resolve_wait_context':
          return { data: this.rpcWorkerResolveWaitContext(params), error: null };
        case 'worker_find_matching_waits':
          return { data: this.rpcWorkerFindMatchingWaits(params), error: null };
        case 'worker_create_approval':
          return { data: this.rpcWorkerCreateApproval(params), error: null };
        case 'worker_resolve_approval':
          return this.rpcWorkerResolveApproval(params);
        case 'worker_claim_due_automation_jobs':
          return { data: this.rpcWorkerClaimDueAutomationJobs(params), error: null };
        case 'worker_update_process_schedule':
          return { data: this.rpcWorkerUpdateProcessSchedule(params), error: null };
        case 'worker_crud_internal_task':
          return this.rpcWorkerCrudInternalTask(params);
        case 'worker_query_products':
          return { data: this.rpcWorkerQueryProducts(params), error: null };
        case 'worker_query_store_orders':
          return { data: this.rpcWorkerQueryStoreOrders(params), error: null };
        case 'worker_update_store_order_status_safe':
          return this.rpcWorkerUpdateStoreOrderStatusSafe(params);
        case 'worker_query_contacts':
          return { data: this.rpcWorkerQueryContacts(params), error: null };
        case 'worker_get_workspace_byok_agent':
          return { data: this.rpcWorkerGetWorkspaceByokAgent(params), error: null };
        case 'worker_query_workspace_business_data':
          return this.rpcWorkerQueryWorkspaceBusinessData(params);
        default:

          return {
            data: null,
            error: { code: '42883', message: `function public.${fnName} does not exist` },
          };
      }
    } catch (err: any) {
      return {
        data: null,
        error: {
          code: err?.code || 'P0001',
          message: err?.message || String(err),
          details: err?.details ?? null,
          hint: err?.hint ?? null,
        },
      };
    }
  }

  private getWorkspacePlan(workspaceId: string): SimulatorRow {
    const ws = this.tables.workspaces.find((w) => w.id === workspaceId);
    const sub = this.tables.subscriptions.find(
      (s) => s.workspace_id === workspaceId && ['active', 'trial'].includes(s.status)
    );
    const planId = sub?.plan_id ?? ws?.plan_id;
    return (
      this.tables.plans.find((p) => p.id === planId) ??
      this.tables.plans.find((p) => p.slug === 'free')!
    );
  }

  private rpcWorkerIngestInboundMessage(params: Record<string, any>): SimulatorRow {
    const agent = this.tables.agents.find((a) => a.id === params.p_agent_id);
    if (!agent) return { ok: false, reason: 'agent_not_found' };

    const waMsgId = typeof params.p_wa_message_id === 'string' ? params.p_wa_message_id.trim() : '';
    if (waMsgId && this.tables.messages.some((m) => m.wa_message_id === waMsgId)) {
      return { ok: false, reason: 'duplicate_message' };
    }

    const now = this.nowIso();
    let contact = this.tables.contacts.find(
      (c) => c.workspace_id === agent.workspace_id && c.phone_number === params.p_contact_phone
    );
    if (!contact) {
      contact = this.prepareRowForInsert('contacts', {
        workspace_id: agent.workspace_id,
        phone_number: params.p_contact_phone,
        display_name: params.p_push_name?.trim() || params.p_contact_phone,
      });
      this.tables.contacts.push(contact);
    }

    let conv = this.tables.conversations.find(
      (c) => c.agent_id === agent.id && c.contact_id === contact!.id
    );
    let isNewConversation = false;
    if (!conv) {
      isNewConversation = true;
      conv = this.prepareRowForInsert('conversations', {
        agent_id: agent.id,
        contact_id: contact.id,
        control_mode: 'ai_active',
        last_message_at: now,
        unread_count: 1,
      });
      this.tables.conversations.push(conv);
    } else {
      conv.last_message_at = now;
      conv.unread_count = (conv.unread_count || 0) + 1;
      conv.updated_at = now;
    }

    const msg = this.prepareRowForInsert('messages', {
      conversation_id: conv.id,
      wa_message_id: waMsgId || null,
      sender_type: 'contact',
      message_type: params.p_message_type || 'text',
      image_metadata: params.p_image_metadata ?? null,
      content: params.p_content ?? '',
      delivery_status: 'received',
    });
    this.tables.messages.push(msg);

    const plan = this.getWorkspacePlan(agent.workspace_id);
    return {
      ok: true,
      workspaceId: agent.workspace_id,
      agentStatus: agent.status,
      agentLanguage: agent.primary_language,
      planSlug: plan.slug,
      hasVoiceUnderstanding: Boolean(plan.capabilities?.voice_message_understanding),
      conversationId: conv.id,
      contactId: contact.id,
      controlMode: conv.control_mode,
      preferredLanguage: conv.preferred_language ?? null,
      messageId: msg.id,
      isNewConversation,
      todayDouala: getDoualaDate(this.now()),
    };
  }

  private rpcWorkerRecordOutboundMessage(params: Record<string, any>): string {
    const now = this.nowIso();
    const msg = this.prepareRowForInsert('messages', {
      conversation_id: params.p_conversation_id,
      wa_message_id: params.p_wa_message_id ? String(params.p_wa_message_id).trim() || null : null,
      sender_type: params.p_sender_type || 'agent',
      message_type: 'text',
      content: params.p_content ?? '',
      delivery_status: 'sent',
    });
    this.tables.messages.push(msg);

    const conv = this.tables.conversations.find((c) => c.id === params.p_conversation_id);
    if (conv) {
      conv.last_message_at = now;
      conv.updated_at = now;
    }
    return msg.id;
  }

  private rpcWorkerGetAiContext(params: Record<string, any>): SimulatorRow {
    const agent = this.tables.agents.find((a) => a.id === params.p_agent_id);
    if (!agent) return { ok: false, error: 'agent_not_found' };
    const conv = this.tables.conversations.find(
      (c) => c.id === params.p_conversation_id && c.agent_id === agent.id
    );
    if (!conv) return { ok: false, error: 'conversation_not_found' };

    const cred = agent.ai_credential_id
      ? this.tables.ai_credentials.find((cr) => cr.id === agent.ai_credential_id) ?? null
      : this.tables.ai_credentials.find((cr) => cr.workspace_id === agent.workspace_id && cr.is_valid) ?? null;

    const plan = this.getWorkspacePlan(agent.workspace_id);
    const contact = this.tables.contacts.find((c) => c.id === conv.contact_id) ?? null;
    const recentMessages = this.tables.messages
      .filter((m) => m.conversation_id === conv.id)
      .sort((a, b) => (a.created_at < b.created_at ? -1 : 1))
      .slice(-20);

    return {
      ok: true,
      agent: deepClone(agent),
      conversation: { ...deepClone(conv), contact: deepClone(contact) },
      credential: cred
        ? { id: cred.id, provider: cred.provider, encrypted_api_key: cred.encrypted_api_key }
        : null,
      plan: deepClone(plan),
      voiceEntitlement: {
        hasVoiceUnderstanding: Boolean(plan.capabilities?.voice_message_understanding),
      },
      settings: this.tables.app_commercial_settings[0] ?? null,
      contactMemories: this.tables.contact_memories.filter((m) => m.contact_id === conv.contact_id),
      conversationMemories: this.tables.conversation_memories.filter(
        (m) => m.conversation_id === conv.id
      ),
      knowledgeChunks: this.tables.agent_knowledge_chunks.filter((k) => k.agent_id === agent.id),
      recentMessages: deepClone(recentMessages),
    };
  }

  private rpcWorkerCheckControlMode(params: Record<string, any>): string | null {
    return this.tables.conversations.find((c) => c.id === params.p_conversation_id)?.control_mode ?? null;
  }

  private rpcReserveAiReplyQuota(params: Record<string, any>): SimulatorRow {
    const ws = this.tables.workspaces.find((w) => w.id === params.p_workspace_id);
    if (ws?.status === 'suspended') {
      return { allowed: false, reason: 'workspace_suspended' };
    }
    const existing = this.tables.quota_reply_reservations.find(
      (r) => r.idempotency_key === params.p_idempotency_key
    );
    const plan = this.getWorkspacePlan(params.p_workspace_id);
    const periodDate = getDoualaDate(this.now());

    if (existing && (existing.status === 'reserved' || existing.status === 'confirmed')) {
      return {
        allowed: true,
        idempotent: true,
        reservationId: existing.id,
        planSlug: plan.slug,
        hasWatermark: Boolean(plan.has_watermark),
        periodDate,
      };
    }

    const resRow = this.prepareRowForInsert('quota_reply_reservations', {
      workspace_id: params.p_workspace_id,
      agent_id: params.p_agent_id,
      conversation_id: params.p_conversation_id,
      contact_phone: params.p_contact_phone,
      idempotency_key: params.p_idempotency_key,
      status: 'reserved',
      period_date: periodDate,
    });
    this.tables.quota_reply_reservations.push(resRow);

    return {
      allowed: true,
      idempotent: false,
      reservationId: resRow.id,
      planSlug: plan.slug,
      hasWatermark: Boolean(plan.has_watermark),
      periodDate,
      usedNewConversations: 1,
      maxNewConversations: plan.max_daily_new_conversations,
      usedConvReplies: 1,
      maxConvReplies: plan.max_daily_bot_replies_per_conv,
    };
  }

  private rpcConfirmAiReplyQuota(params: Record<string, any>): boolean {
    const row = this.tables.quota_reply_reservations.find(
      (r) => r.idempotency_key === params.p_idempotency_key && r.status === 'reserved'
    );
    if (!row) return false;
    row.status = 'confirmed';
    row.wa_message_id = params.p_wa_message_id ?? null;
    row.updated_at = this.nowIso();
    return true;
  }

  private rpcReleaseAiReplyQuota(params: Record<string, any>): boolean {
    const row = this.tables.quota_reply_reservations.find(
      (r) => r.idempotency_key === params.p_idempotency_key && r.status === 'reserved'
    );
    if (!row) return false;
    row.status = 'released';
    row.reason = params.p_reason || 'dispatch_aborted';
    row.updated_at = this.nowIso();
    return true;
  }

  private rpcWorkerUpsertMemories(params: Record<string, any>): boolean {
    const contactItems = Array.isArray(params.p_contact_items) ? params.p_contact_items : [];
    const convItems = Array.isArray(params.p_conversation_items) ? params.p_conversation_items : [];
    for (const item of contactItems) {
      const existing = this.tables.contact_memories.find(
        (m) => m.contact_id === params.p_contact_id && m.key === item.key
      );
      if (existing) {
        existing.value = item.value;
        existing.confidence = item.confidence ?? existing.confidence;
        existing.updated_at = this.nowIso();
      } else {
        this.tables.contact_memories.push(
          this.prepareRowForInsert('contact_memories', {
            contact_id: params.p_contact_id,
            key: item.key,
            value: item.value,
            confidence: item.confidence ?? 0.9,
          })
        );
      }
    }
    for (const item of convItems) {
      const existing = this.tables.conversation_memories.find(
        (m) => m.conversation_id === params.p_conversation_id && m.key === item.key
      );
      if (existing) {
        existing.value = item.value;
        existing.confidence = item.confidence ?? existing.confidence;
        existing.updated_at = this.nowIso();
      } else {
        this.tables.conversation_memories.push(
          this.prepareRowForInsert('conversation_memories', {
            conversation_id: params.p_conversation_id,
            key: item.key,
            value: item.value,
            confidence: item.confidence ?? 0.9,
          })
        );
      }
    }
    return true;
  }

  private rpcWorkerLogExecution(params: Record<string, any>): string {
    const log = this.prepareRowForInsert('execution_logs', {
      workspace_id: params.p_workspace_id ?? null,
      agent_id: params.p_agent_id ?? null,
      level: params.p_level ?? 'info',
      event_type: params.p_event_type ?? 'info',
      message: params.p_message ?? '',
      details: params.p_details ?? {},
    });
    this.tables.execution_logs.push(log);
    return log.id;
  }

  private rpcWorkerUpdateWaStatus(params: Record<string, any>): boolean {
    const conn = this.tables.whatsapp_connections.find((c) => c.agent_id === params.p_agent_id);
    if (!conn) return false;
    conn.status = params.p_status;
    conn.pairing_code = params.p_pairing_code ?? null;
    conn.pairing_code_expires_at = params.p_pairing_expires_at ?? null;
    conn.disconnect_reason = params.p_reason ?? null;
    conn.updated_at = this.nowIso();
    return true;
  }

  private rpcWorkerGetCatalogContext(params: Record<string, any>): SimulatorRow[] {
    const q = String(params.p_query || '').toLowerCase();
    const limit = Number(params.p_limit || 10);
    return this.tables.products
      .filter(
        (p) =>
          p.workspace_id === params.p_workspace_id &&
          p.is_active !== false &&
          (!q || String(p.title || '').toLowerCase().includes(q) || String(p.sku || '').toLowerCase().includes(q))
      )
      .slice(0, limit)
      .map((p) => deepClone(p));
  }

  private rpcWorkerGetGroupConfig(params: Record<string, any>): SimulatorRow | null {
    return (
      this.tables.whatsapp_group_configs.find(
        (g) => g.agent_id === params.p_agent_id && g.group_jid === params.p_group_jid
      ) ?? null
    );
  }

  private rpcWorkerIngestAudioMessage(params: Record<string, any>): SimulatorRow {
    const res = this.rpcWorkerIngestInboundMessage({
      ...params,
      p_message_type: 'audio',
      p_content: params.p_content ?? '',
    });
    return res;
  }

  private rpcWorkerUpdateVoiceResult(params: Record<string, any>): boolean {
    const msg = this.tables.messages.find((m) => m.id === params.p_message_id);
    if (!msg) return false;
    msg.voice_metadata = params.p_voice_metadata ?? params.p_metadata ?? null;
    if (params.p_transcript) msg.content = params.p_transcript;
    return true;
  }

  private rpcWorkerSetConversationContext(params: Record<string, any>): boolean {
    const conv = this.tables.conversations.find((c) => c.id === params.p_conversation_id);
    if (!conv) return false;
    if ('p_preferred_language' in params) conv.preferred_language = params.p_preferred_language;
    if ('p_clarification_state' in params) conv.clarification_state = params.p_clarification_state;
    conv.updated_at = this.nowIso();
    return true;
  }

  private rpcGetWorkspaceQuotaSnapshot(
    params: Record<string, any>,
    auth: SimulatorAuthContext
  ): SimulatorResult<any> {
    const wsId = params.p_workspace_id;
    if (auth.mode === 'user' && auth.userId && !this.isSuperAdmin(auth.userId)) {
      if (!this.isWorkspaceMember(auth.userId, wsId)) {
        return { data: null, error: makeRlsError('workspaces', 'select') };
      }
    }
    const ws = this.tables.workspaces.find((w) => w.id === wsId);
    if (!ws) return { data: { error: 'workspace_not_found' }, error: null };
    const plan = this.getWorkspacePlan(wsId);
    return {
      data: {
        workspaceId: wsId,
        workspaceStatus: ws.status,
        planSlug: plan.slug,
        periodDate: getDoualaDate(this.now()),
        hasWatermark: Boolean(plan.has_watermark),
        hasVoiceUnderstanding: Boolean(plan.capabilities?.voice_message_understanding),
        capabilities: plan.capabilities ?? {},
        maxAgents: plan.max_agents,
        maxConnections: plan.max_connections,
        maxKnowledgeDocs: plan.max_knowledge_docs,
        maxDailyNewConversations: plan.max_daily_new_conversations,
        maxDailyBotRepliesPerConv: plan.max_daily_bot_replies_per_conv,
        historyRetentionDays: plan.history_retention_days,
        allowedKnowledgeTypes: plan.allowed_knowledge_types ?? [],
        dailyNewConversationsUsed: 0,
        dailyBotRepliesUsed: 0,
        agentsCount: this.tables.agents.filter((a) => a.workspace_id === wsId).length,
        connectionsCount: this.tables.whatsapp_connections.filter((c) => c.workspace_id === wsId).length,
        subscriptionStatus: 'active',
        billingCycle: 'monthly',
        currentPeriodEnd: null,
      },
      error: null,
    };
  }

  private rpcBootstrapUserWorkspace(
    params: Record<string, any>,
    auth: SimulatorAuthContext
  ): SimulatorResult<any> {
    if (auth.mode !== 'user' || !auth.userId) {
      return { data: null, error: makeRlsError('workspaces', 'insert') };
    }
    const existingMember = this.tables.workspace_members.find((m) => m.user_id === auth.userId);
    if (existingMember) {
      return { data: { workspaceId: existingMember.workspace_id }, error: null };
    }
    const wsId = crypto.randomUUID();
    const freePlan = this.tables.plans.find((p) => p.slug === 'free');
    const ws = this.prepareRowForInsert('workspaces', {
      id: wsId,
      name: params.p_full_name ? `${params.p_full_name} Workspace` : 'Workspace',
      slug: `ws-${wsId.slice(0, 8)}`,
      owner_id: auth.userId,
      plan_id: freePlan?.id ?? null,
      status: 'active',
    });
    this.tables.workspaces.push(ws);
    this.tables.workspace_members.push(
      this.prepareRowForInsert('workspace_members', {
        workspace_id: wsId,
        user_id: auth.userId,
        role: 'owner',
      })
    );
    return { data: { workspaceId: wsId }, error: null };
  }

  private rpcUpdateStoreOrderStatus(
    params: Record<string, any>,
    auth: SimulatorAuthContext
  ): SimulatorResult<any> {
    const order = this.tables.store_orders.find((o) => o.id === params.p_order_id);
    if (!order) return { data: { ok: false, error: 'order_not_found' }, error: null };
    if (auth.mode === 'user' && auth.userId && !this.isSuperAdmin(auth.userId)) {
      if (!this.isWorkspaceMember(auth.userId, order.workspace_id)) {
        return { data: null, error: makeRlsError('store_orders', 'update') };
      }
    }
    if (params.p_order_status) order.order_status = params.p_order_status;
    if (params.p_payment_status) order.payment_status = params.p_payment_status;
    if (params.p_notes !== undefined) order.notes = params.p_notes;
    order.updated_at = this.nowIso();
    return { data: { ok: true, order: deepClone(order) }, error: null };
  }

  // ==================================================================
  // New Universal Automation Engine RPCs
  // ==================================================================

  private rpcWorkerGetAutomationContext(params: Record<string, any>): SimulatorRow {
    const wsId = params.p_workspace_id;
    const execId = params.p_execution_id;
    const execution = this.tables.automation_executions.find(
      (e) => e.id === execId && e.workspace_id === wsId
    );
    if (!execution) {
      return { ok: false, error: 'execution_not_found' };
    }
    const processDef = execution.process_id
      ? this.tables.automation_processes.find(
          (p) => p.id === execution.process_id && p.workspace_id === wsId
        ) ?? null
      : null;

    return {
      ok: true,
      execution: deepClone(execution),
      process: processDef ? deepClone(processDef) : null,
      waits: deepClone(
        this.tables.pending_wait_contexts
          .filter((w) => w.execution_id === execId && w.workspace_id === wsId)
          .sort((a, b) => (a.created_at < b.created_at ? -1 : 1))
      ),
      approvals: deepClone(
        this.tables.automation_approvals
          .filter((a) => a.execution_id === execId && a.workspace_id === wsId)
          .sort((a, b) => (a.created_at > b.created_at ? -1 : 1))
      ),
      tasks: deepClone(
        this.tables.internal_tasks
          .filter((t) => t.execution_id === execId && t.workspace_id === wsId)
          .sort((a, b) => (a.created_at > b.created_at ? -1 : 1))
      ),
      events: deepClone(
        this.tables.automation_execution_events
          .filter((ev) => ev.execution_id === execId && ev.workspace_id === wsId)
          .sort((a, b) => (a.created_at < b.created_at ? -1 : 1))
          .slice(-50)
      ),
      ledger: deepClone(
        this.tables.automation_action_ledger
          .filter((l) => l.execution_id === execId && l.workspace_id === wsId)
          .sort((a, b) => (a.created_at < b.created_at ? -1 : 1))
      ),
    };
  }

  private rpcWorkerCreateAutomationExecution(params: Record<string, any>): SimulatorRow {
    const wsId = params.p_workspace_id;
    const processId = params.p_process_id ?? null;
    const triggerType = params.p_trigger_type || 'manual';
    if (!['inbound_message', 'cron', 'interval', 'manual'].includes(triggerType)) {
      throw new Error(`Invalid trigger_type: ${triggerType}`);
    }

    const proc = processId
      ? this.tables.automation_processes.find(
          (p) => p.id === processId && p.workspace_id === wsId
        )
      : undefined;
    if (!proc) {
      throw new Error(`Process ${processId} not found in workspace ${wsId}`);
    }

    const agentId = params.p_agent_id ?? proc?.agent_id ?? null;
    if (agentId) {
      const agentExists = this.tables.agents.some(
        (a) => a.id === agentId && a.workspace_id === wsId
      );
      if (!agentExists) {
        throw new Error(`Agent ${agentId} not found in workspace ${wsId}`);
      }
    }

    const exec = this.prepareRowForInsert('automation_executions', {
      workspace_id: wsId,
      process_id: processId,
      agent_id: agentId,
      status: 'running',
      context_state: deepClone(params.p_initial_context ?? {}),
      active_actor_role: 'system',
      trigger_type: triggerType,
      trigger_payload: deepClone(params.p_trigger_payload ?? {}),
      current_step_summary: null,
      step_count: 0,
      max_steps: 50,
      retry_count: 0,
      max_retries: 3,
      next_run_at: null,
      next_retry_at: null,
      lock_token: null,
      locked_until: null,
      error_message: null,
      correlation_key: null,
      started_at: this.nowIso(),
      completed_at: null,
    });
    this.validateRowConstraints('automation_executions', exec);
    this.tables.automation_executions.push(exec);

    this.tables.automation_execution_events.push(
      this.prepareRowForInsert('automation_execution_events', {
        workspace_id: wsId,
        execution_id: exec.id,
        event_type: 'execution_started',
        actor_role: 'system',
        from_status: 'ready',
        to_status: 'running',
        summary: 'Execution demarree',
        payload: { triggerType, processId },
      })
    );

    return { ok: true, execution: deepClone(exec) };
  }

  private rpcWorkerTransitionExecution(params: Record<string, any>): SimulatorRow {
    const wsId = params.p_workspace_id;
    const execId = params.p_execution_id;
    const expectedStatus = params.p_expected_status ?? null;
    const nextStatus = params.p_next_status ?? 'running';

    if (!EXECUTION_STATUS_SET.has(nextStatus)) {
      throw new Error(`Invalid next_status: ${nextStatus}`);
    }

    const exec = this.tables.automation_executions.find(
      (e) => e.id === execId && e.workspace_id === wsId
    );
    if (!exec) {
      return { ok: false, error: 'execution_not_found' };
    }
    if (expectedStatus !== null && exec.status !== expectedStatus) {
      return {
        ok: false,
        error: 'status_mismatch',
        currentStatus: exec.status,
      };
    }

    const prevStatus = exec.status;
    const patch = (params.p_state_patch || {}) as Record<string, any>;
    exec.status = nextStatus;

    if ('contextState' in patch && patch.contextState && typeof patch.contextState === 'object') {
      exec.context_state = { ...(exec.context_state || {}), ...deepClone(patch.contextState) };
    }
    if ('activeActorRole' in patch) exec.active_actor_role = patch.activeActorRole;
    if ('currentStepSummary' in patch) exec.current_step_summary = patch.currentStepSummary;
    if ('stepCount' in patch) {
      exec.step_count = Number(patch.stepCount);
    } else if (patch.incrementStep === true) {
      exec.step_count = (exec.step_count || 0) + 1;
    }
    if ('retryCount' in patch) exec.retry_count = Number(patch.retryCount);
    if ('nextRetryAt' in patch) exec.next_retry_at = patch.nextRetryAt;
    if ('nextRunAt' in patch) exec.next_run_at = patch.nextRunAt;
    exec.lock_token = 'lockToken' in patch ? patch.lockToken : null;
    exec.locked_until = 'lockedUntil' in patch ? patch.lockedUntil : null;
    if ('errorMessage' in patch) exec.error_message = patch.errorMessage;
    if (!exec.started_at && nextStatus === 'running') exec.started_at = this.nowIso();
    if (['completed', 'failed', 'cancelled', 'expired'].includes(nextStatus)) {
      exec.completed_at = exec.completed_at || this.nowIso();
    }
    exec.updated_at = this.nowIso();

    if (params.p_event) {
      this.tables.automation_execution_events.push(
        this.prepareRowForInsert('automation_execution_events', {
          workspace_id: wsId,
          execution_id: exec.id,
          event_type: params.p_event.eventType || params.p_event.event_type || 'status_changed',
          actor_role: params.p_event.actorRole || params.p_event.actor_role || null,
          from_status: prevStatus,
          to_status: nextStatus,
          summary: params.p_event.summary || `Transition ${prevStatus} -> ${nextStatus}`,
          payload: deepClone(params.p_event.payload ?? {}),
        })
      );
    }

    return { ok: true, execution: deepClone(exec) };
  }

  private rpcWorkerClaimActionIdempotency(params: Record<string, any>): SimulatorRow {
    const wsId = params.p_workspace_id;
    const execId = params.p_execution_id;
    const key = params.p_idempotency_key;

    if (!this.tables.automation_executions.some((e) => e.id === execId && e.workspace_id === wsId)) {
      throw new Error(`Execution ${execId} not found in workspace ${wsId}`);
    }

    const existing = this.tables.automation_action_ledger.find(
      (l) => l.workspace_id === wsId && l.execution_id === execId && l.idempotency_key === key
    );

    if (existing) {
      if (existing.status === 'confirmed') {
        return {
          ok: true,
          claimed: false,
          alreadyConfirmed: true,
          inProgress: false,
          responsePayload: deepClone(existing.response_payload),
          externalMessageId: existing.external_message_id,
          attemptCount: existing.attempt_count,
          ledgerId: existing.id,
        };
      }
      if (existing.status === 'pending') {
        return {
          ok: true,
          claimed: false,
          alreadyConfirmed: false,
          inProgress: true,
          attemptCount: existing.attempt_count,
          ledgerId: existing.id,
        };
      }
      existing.status = 'pending';
      existing.attempt_count = (existing.attempt_count || 0) + 1;
      existing.error_message = null;
      existing.claimed_at = this.nowIso();
      existing.updated_at = this.nowIso();
      return {
        ok: true,
        claimed: true,
        alreadyConfirmed: false,
        inProgress: false,
        attemptCount: existing.attempt_count,
        ledgerId: existing.id,
      };
    }

    const now = this.nowIso();
    const entry = this.prepareRowForInsert('automation_action_ledger', {
      workspace_id: wsId,
      execution_id: execId,
      idempotency_key: key,
      action_type: params.p_action_type || 'tool_call',
      status: 'pending',
      attempt_count: 1,
      request_payload: deepClone(params.p_request_payload ?? {}),
      response_payload: null,
      external_message_id: null,
      error_message: null,
      claimed_at: now,
      confirmed_at: null,
    });
    this.tables.automation_action_ledger.push(entry);
    return {
      ok: true,
      claimed: true,
      alreadyConfirmed: false,
      inProgress: false,
      attemptCount: entry.attempt_count,
      ledgerId: entry.id,
    };
  }

  private rpcWorkerCompleteActionIdempotency(params: Record<string, any>): SimulatorRow {
    const wsId = params.p_workspace_id;
    const execId = params.p_execution_id;
    const key = params.p_idempotency_key;
    const status = params.p_status;

    if (!['confirmed', 'failed'].includes(status)) {
      throw new Error(`Invalid completion status: ${status}`);
    }

    const entry = this.tables.automation_action_ledger.find(
      (l) =>
        l.workspace_id === wsId &&
        (!execId || l.execution_id === execId) &&
        l.idempotency_key === key
    );
    if (!entry) return { ok: false, error: 'ledger_entry_not_found' };

    entry.status = status;
    if (params.p_response_payload !== undefined && params.p_response_payload !== null) {
      entry.response_payload = deepClone(params.p_response_payload);
    }
    if (params.p_external_message_id !== undefined && params.p_external_message_id !== null) {
      entry.external_message_id = params.p_external_message_id;
    }
    entry.error_message = params.p_error_message ?? null;
    entry.confirmed_at = status === 'confirmed' ? this.nowIso() : null;
    entry.updated_at = this.nowIso();
    return { ok: true, entry: deepClone(entry) };
  }

  private rpcWorkerCreateWaitContext(params: Record<string, any>): SimulatorRow {
    const wsId = params.p_workspace_id;
    const role = params.p_expected_contact_role || 'client';
    if (!INTERLOCUTOR_ROLE_SET.has(role)) {
      throw new Error(`Invalid expected_contact_role: ${role}`);
    }
    if (!this.tables.automation_executions.some((e) => e.id === params.p_execution_id && e.workspace_id === wsId)) {
      throw new Error(`Execution ${params.p_execution_id} not found in workspace ${wsId}`);
    }
    if (
      params.p_expected_contact_id &&
      !this.tables.contacts.some((c) => c.id === params.p_expected_contact_id && c.workspace_id === wsId)
    ) {
      throw new Error(`Contact ${params.p_expected_contact_id} not found in workspace ${wsId}`);
    }

    const defaultExpiry = new Date(this.now().getTime() + 24 * 3600_000).toISOString();
    const wait = this.prepareRowForInsert('pending_wait_contexts', {
      workspace_id: wsId,
      execution_id: params.p_execution_id,
      expected_contact_id: params.p_expected_contact_id ?? null,
      expected_contact_phone: params.p_expected_contact_phone ?? null,
      expected_reply_jid: params.p_expected_reply_jid ?? null,
      expected_contact_role: role,
      outbound_message_id: params.p_outbound_message_id ?? null,
      correlation_id: params.p_correlation_id || crypto.randomUUID(),
      expected_response_type: params.p_expected_response_type || 'text',
      expected_criteria: deepClone(params.p_expected_criteria ?? {}),
      status: 'active',
      reminder_count: 0,
      next_reminder_at: params.p_next_reminder_at ?? null,
      expires_at: params.p_expires_at ?? defaultExpiry,
      matched_message_id: null,
      matched_payload: null,
      matched_at: null,
      resolution_note: null,
    });
    this.validateRowConstraints('pending_wait_contexts', wait);
    this.tables.pending_wait_contexts.push(wait);
    return { ok: true, waitContext: deepClone(wait) };
  }

  private rpcWorkerResolveWaitContext(params: Record<string, any>): SimulatorRow {
    const wsId = params.p_workspace_id;
    const waitId = params.p_wait_id ?? params.p_wait_context_id ?? params.p_id;
    const status = params.p_status;
    if (!PENDING_WAIT_STATUS_SET.has(status)) {
      throw new Error(`Invalid wait status: ${status}`);
    }

    const wait = this.tables.pending_wait_contexts.find(
      (w) => w.id === waitId && w.workspace_id === wsId
    );
    if (!wait) return { ok: false, error: 'wait_not_found' };
    if (wait.status === 'matched' && status === 'matched') {
      return { ok: false, error: 'wait_already_matched', waitContext: deepClone(wait) };
    }

    wait.status = status;
    if (params.p_matched_message_id) wait.matched_message_id = params.p_matched_message_id;
    if (params.p_matched_payload) wait.matched_payload = deepClone(params.p_matched_payload);
    if (status === 'matched' && !wait.matched_at) wait.matched_at = this.nowIso();
    wait.next_reminder_at =
      status !== 'active' ? null : (params.p_next_reminder_at ?? wait.next_reminder_at);
    if (params.p_increment_reminder) wait.reminder_count = (wait.reminder_count || 0) + 1;
    if (params.p_resolution_note) wait.resolution_note = params.p_resolution_note;
    wait.updated_at = this.nowIso();
    return { ok: true, waitContext: deepClone(wait) };
  }

  private rpcWorkerFindMatchingWaits(params: Record<string, any>): SimulatorRow {
    const wsId = params.p_workspace_id;
    const contactId = params.p_contact_id ?? null;
    const contactDigits = normalizePhoneDigits(params.p_contact_phone);
    const quotedWaMessageId = params.p_quoted_wa_message_id ?? null;
    const correlationId = params.p_correlation_id ?? null;
    const nowMs = this.now().getTime();

    const matchedRows = this.tables.pending_wait_contexts
      .filter((w) => {
        if (w.workspace_id !== wsId || w.status !== 'active') return false;
        const expiresMs = parseEpochMs(w.expires_at);
        if (expiresMs !== null && expiresMs <= nowMs) return false;
        const exec = this.tables.automation_executions.find(
          (e) => e.id === w.execution_id && e.workspace_id === wsId
        );
        if (!exec || !['waiting_event', 'running', 'waiting_human'].includes(exec.status)) {
          return false;
        }
        const quoteMatch =
          Boolean(quotedWaMessageId) && w.outbound_message_id === quotedWaMessageId;
        const corrMatch = Boolean(correlationId) && w.correlation_id === correlationId;
        const contactIdMatch =
          Boolean(contactId) && w.expected_contact_id === contactId;
        const phoneMatch =
          Boolean(contactDigits) &&
          (normalizePhoneDigits(w.expected_contact_phone) === contactDigits ||
            normalizePhoneDigits(w.expected_reply_jid) === contactDigits);
        return quoteMatch || corrMatch || contactIdMatch || phoneMatch;
      })
      .sort((a, b) => {
        const aq = quotedWaMessageId && a.outbound_message_id === quotedWaMessageId ? 0 : 1;
        const bq = quotedWaMessageId && b.outbound_message_id === quotedWaMessageId ? 0 : 1;
        if (aq !== bq) return aq - bq;
        const ac = correlationId && a.correlation_id === correlationId ? 0 : 1;
        const bc = correlationId && b.correlation_id === correlationId ? 0 : 1;
        if (ac !== bc) return ac - bc;
        return a.created_at < b.created_at ? -1 : 1;
      });

    const matches = matchedRows.map((w) => {
      const exec = this.tables.automation_executions.find((e) => e.id === w.execution_id)!;
      const proc = this.tables.automation_processes.find((p) => p.id === exec.process_id);
      return {
        wait: deepClone(w),
        execution: deepClone(exec),
        process: proc
          ? {
              id: proc.id,
              name: proc.name,
              summary: proc.summary,
              spec: deepClone(proc.spec),
            }
          : null,
      };
    });

    return { ok: true, matches };
  }

  private rpcWorkerCreateApproval(params: Record<string, any>): SimulatorRow {
    const wsId = params.p_workspace_id;
    if (!this.tables.automation_executions.some((e) => e.id === params.p_execution_id && e.workspace_id === wsId)) {
      throw new Error(`Execution ${params.p_execution_id} not found in workspace ${wsId}`);
    }
    const approval = this.prepareRowForInsert('automation_approvals', {
      workspace_id: wsId,
      execution_id: params.p_execution_id,
      action_type: params.p_action_type || 'sensitive_action',
      tool_name: params.p_tool_name || params.p_action_type || 'sensitive_tool',
      title: params.p_title || '',
      summary: params.p_summary || params.p_description || '',
      payload: deepClone(params.p_payload ?? params.p_proposed_payload ?? {}),
      idempotency_key: params.p_idempotency_key ?? null,
      status: 'pending',
      requested_by_execution: params.p_execution_id,
      requested_by_role: params.p_requested_by_role ?? null,
      decided_by: null,
      decision_comment: null,
      decided_at: null,
      expires_at: params.p_expires_at ?? null,
    });
    this.validateRowConstraints('automation_approvals', approval);
    this.tables.automation_approvals.push(approval);
    return { ok: true, approval: deepClone(approval) };
  }

  private rpcWorkerResolveApproval(params: Record<string, any>): SimulatorResult<any> {
    const wsId = params.p_workspace_id;
    const approvalId = params.p_approval_id;
    const decision = params.p_decision;
    const reviewerUserId = params.p_reviewer_user_id ?? null;

    if (!['approved', 'rejected', 'expired'].includes(decision)) {
      throw new Error(`Invalid approval decision: ${decision}`);
    }

    if (reviewerUserId) {
      const reviewerRole = this.getMemberRole(reviewerUserId, wsId);
      if (!reviewerRole || !['owner', 'admin'].includes(reviewerRole)) {
        return {
          data: null,
          error: {
            code: '42501',
            message: `Insufficient workspace role to decide approval (role=${reviewerRole || 'none'})`,
          },
        };
      }
    }

    const approval = this.tables.automation_approvals.find(
      (a) => a.id === approvalId && a.workspace_id === wsId
    );
    if (!approval) {
      return { data: { ok: false, error: 'approval_not_found' }, error: null };
    }

    if (approval.status !== 'pending') {
      return {
        data: { ok: false, error: 'approval_already_resolved', approval: deepClone(approval) },
        error: null,
      };
    }

    const now = this.nowIso();
    approval.status = decision;
    approval.decided_by = reviewerUserId;
    approval.decision_comment = params.p_comment ?? null;
    approval.decided_at = now;
    approval.updated_at = now;

    this.tables.automation_execution_events.push(
      this.prepareRowForInsert('automation_execution_events', {
        workspace_id: wsId,
        execution_id: approval.execution_id,
        event_type: 'approval_resolved',
        actor_role: 'responsable',
        summary: `Approbation ${approval.tool_name}: ${decision}`,
        payload: {
          approvalId: approval.id,
          decision,
          decidedBy: reviewerUserId,
          comment: params.p_comment ?? null,
        },
      })
    );

    return { data: { ok: true, approval: deepClone(approval) }, error: null };
  }

  private rpcWorkerClaimDueAutomationJobs(params: Record<string, any>): SimulatorRow {
    const limit = Math.max(1, Math.min(Number(params.p_limit || 10), 50));
    const nowDate = this.now();
    const nowMs = nowDate.getTime();
    const nowIso = nowDate.toISOString();

    const retries: SimulatorRow[] = [];
    const waitReminders: SimulatorRow[] = [];
    const waitExpirations: SimulatorRow[] = [];
    const scheduledProcesses: SimulatorRow[] = [];

    // 1) Due retries
    for (const exec of this.tables.automation_executions) {
      if (retries.length >= limit) break;
      const dueMs = parseEpochMs(exec.next_retry_at || exec.next_run_at);
      const lockedUntilMs = parseEpochMs(exec.locked_until);
      if (
        exec.status === 'retrying' &&
        dueMs !== null &&
        dueMs <= nowMs &&
        (lockedUntilMs === null || lockedUntilMs <= nowMs)
      ) {
        exec.status = 'running';
        exec.next_retry_at = null;
        exec.next_run_at = null;
        exec.locked_until = new Date(nowMs + 60_000).toISOString();
        exec.updated_at = nowIso;
        retries.push({
          id: exec.id,
          workspaceId: exec.workspace_id,
          processId: exec.process_id,
          agentId: exec.agent_id,
          retryCount: exec.retry_count,
        });
      }
    }

    // 2) Due wait reminders
    for (const wait of this.tables.pending_wait_contexts) {
      if (waitReminders.length >= limit) break;
      const nextReminderMs = parseEpochMs(wait.next_reminder_at);
      const expiresMs = parseEpochMs(wait.expires_at);
      if (
        wait.status === 'active' &&
        nextReminderMs !== null &&
        nextReminderMs <= nowMs &&
        (expiresMs === null || expiresMs > nowMs)
      ) {
        wait.reminder_count = (wait.reminder_count || 0) + 1;
        wait.next_reminder_at = null;
        wait.updated_at = nowIso;
        waitReminders.push({
          id: wait.id,
          workspaceId: wait.workspace_id,
          executionId: wait.execution_id,
          expectedContactId: wait.expected_contact_id,
          expectedContactPhone: wait.expected_contact_phone,
          expectedReplyJid: wait.expected_reply_jid,
          expectedContactRole: wait.expected_contact_role,
          correlationId: wait.correlation_id,
          reminderCount: wait.reminder_count,
        });
      }
    }

    // 3) Due wait expirations
    for (const wait of this.tables.pending_wait_contexts) {
      if (waitExpirations.length >= limit) break;
      const expiresMs = parseEpochMs(wait.expires_at);
      if (
        wait.status === 'active' &&
        expiresMs !== null &&
        expiresMs <= nowMs
      ) {
        wait.status = 'expired';
        wait.next_reminder_at = null;
        wait.updated_at = nowIso;
        waitExpirations.push({
          id: wait.id,
          workspaceId: wait.workspace_id,
          executionId: wait.execution_id,
          expectedContactRole: wait.expected_contact_role,
          correlationId: wait.correlation_id,
          expiresAt: wait.expires_at,
        });
      }
    }

    // 4) Due scheduled processes
    for (const proc of this.tables.automation_processes) {
      if (scheduledProcesses.length >= limit) break;
      const nextRunMs = parseEpochMs(proc.next_run_at);
      if (
        proc.status === 'ready' &&
        ['cron', 'interval'].includes(proc.trigger_type) &&
        nextRunMs !== null &&
        nextRunMs <= nowMs
      ) {
        proc.last_run_at = nowIso;
        const deltaMs =
          proc.trigger_type === 'interval' && proc.interval_seconds
            ? proc.interval_seconds * 1000
            : 60_000;
        proc.next_run_at = new Date(nowMs + deltaMs).toISOString();
        proc.updated_at = nowIso;
        scheduledProcesses.push({
          id: proc.id,
          workspaceId: proc.workspace_id,
          agentId: proc.agent_id,
          name: proc.name,
          triggerType: proc.trigger_type,
          cronExpression: proc.cron_expression,
          intervalSeconds: proc.interval_seconds,
          spec: deepClone(proc.spec),
        });
      }
    }

    return {
      ok: true,
      retries,
      waitReminders,
      waitExpirations,
      scheduledProcesses,
    };
  }

  private rpcWorkerUpdateProcessSchedule(params: Record<string, any>): SimulatorRow {
    const proc = this.tables.automation_processes.find(
      (p) => p.id === params.p_process_id && p.workspace_id === params.p_workspace_id
    );
    if (!proc) return { ok: false, error: 'process_not_found' };
    proc.next_run_at = params.p_next_run_at;
    proc.updated_at = this.nowIso();
    return { ok: true, process: deepClone(proc) };
  }

  private rpcWorkerCrudInternalTask(params: Record<string, any>): SimulatorResult<any> {
    const wsId = params.p_workspace_id;
    const operation = params.p_operation || params.p_action || 'list';
    const payload = (params.p_payload || {}) as Record<string, any>;

    if (operation === 'create') {
      const role = payload.assigneeRole || 'collaborateur';
      if (!INTERLOCUTOR_ROLE_SET.has(role)) {
        throw new Error(`Invalid assignee_role: ${role}`);
      }
      if (
        payload.executionId &&
        !this.tables.automation_executions.some(
          (e) => e.id === payload.executionId && e.workspace_id === wsId
        )
      ) {
        throw new Error('Execution not found in workspace');
      }
      const task = this.prepareRowForInsert('internal_tasks', {
        workspace_id: wsId,
        execution_id: payload.executionId || null,
        assigned_contact_id: payload.assignedContactId || null,
        assigned_user_id: payload.assignedUserId || null,
        assignee_role: role,
        assignee_name: payload.assigneeName || null,
        assignee_phone: payload.assigneePhone || null,
        title: payload.title || 'Tache interne',
        description: payload.description || null,
        priority: payload.priority || 'normal',
        status: payload.status || 'pending',
        due_at: payload.dueAt || null,
        completed_at: null,
        metadata: deepClone(payload.metadata ?? {}),
      });
      this.tables.internal_tasks.push(task);
      return { data: { ok: true, task: deepClone(task) }, error: null };
    }

    if (operation === 'list') {
      const rows = this.tables.internal_tasks.filter((t) => {
        if (t.workspace_id !== wsId) return false;
        if (payload.status && t.status !== payload.status) return false;
        if (payload.executionId && t.execution_id !== payload.executionId) return false;
        return true;
      });
      return { data: { ok: true, tasks: deepClone(rows) }, error: null };
    }

    const task = this.tables.internal_tasks.find(
      (t) => t.id === params.p_task_id && t.workspace_id === wsId
    );
    if (!task) return { data: { ok: false, error: 'task_not_found' }, error: null };

    if (operation === 'get') {
      return { data: { ok: true, task: deepClone(task) }, error: null };
    }

    if (['update', 'complete', 'cancel'].includes(operation)) {
      const nextStatus =
        operation === 'complete'
          ? 'completed'
          : operation === 'cancel'
            ? 'cancelled'
            : payload.status || task.status;
      if (payload.title) task.title = payload.title;
      if ('description' in payload) task.description = payload.description;
      if (payload.priority) task.priority = payload.priority;
      task.status = nextStatus;
      if ('dueAt' in payload) task.due_at = payload.dueAt || null;
      if (nextStatus === 'completed' && !task.completed_at) task.completed_at = this.nowIso();
      if (payload.metadata && typeof payload.metadata === 'object') {
        task.metadata = { ...(task.metadata || {}), ...deepClone(payload.metadata) };
      }
      task.updated_at = this.nowIso();
      return { data: { ok: true, task: deepClone(task) }, error: null };
    }

    throw new Error(`Invalid operation: ${operation}`);
  }

  private rpcWorkerQueryProducts(params: Record<string, any>): SimulatorRow {
    const wsId = params.p_workspace_id;
    const q = String(params.p_query || '').trim().toLowerCase();
    const onlyActive = params.p_only_active ?? true;
    const inStockOnly = params.p_in_stock_only ?? false;
    const limit = Math.max(1, Math.min(Number(params.p_limit || 25), 100));

    const products = this.tables.products
      .filter((p) => {
        if (p.workspace_id !== wsId) return false;
        if (onlyActive && p.is_active === false) return false;
        if (inStockOnly && p.track_stock !== false && (p.stock_quantity ?? 0) <= 0) return false;
        if (
          q &&
          !String(p.title || '').toLowerCase().includes(q) &&
          !String(p.sku || '').toLowerCase().includes(q) &&
          !String(p.description || '').toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .slice(0, limit)
      .map((p) => ({
        id: p.id,
        workspaceId: p.workspace_id,
        title: p.title,
        slug: p.slug,
        description: p.description ?? null,
        basePriceXaf: p.base_price_xaf,
        sku: p.sku ?? null,
        isActive: p.is_active !== false,
        stockQuantity: p.stock_quantity ?? 0,
        trackStock: p.track_stock ?? true,
        hasVariants: Boolean(p.has_variants),
        variants: this.tables.product_variants
          .filter(
            (v) =>
              v.product_id === p.id &&
              v.workspace_id === wsId &&
              (!onlyActive || v.is_active !== false)
          )
          .map((v) => ({
            id: v.id,
            title: v.title,
            sku: v.sku ?? null,
            priceXaf: v.price_xaf,
            stockQuantity: v.stock_quantity ?? 0,
            trackStock: v.track_stock ?? true,
            attributes: v.attributes ?? {},
            isActive: v.is_active !== false,
          })),
      }));

    return { ok: true, products };
  }

  private rpcWorkerQueryStoreOrders(params: Record<string, any>): SimulatorRow {
    const wsId = params.p_workspace_id;
    const normPhone = normalizePhoneDigits(params.p_customer_phone);
    const limit = Math.max(1, Math.min(Number(params.p_limit || 20), 100));

    const orders = this.tables.store_orders
      .filter((o) => {
        if (o.workspace_id !== wsId) return false;
        if (params.p_order_id && o.id !== params.p_order_id) return false;
        if (params.p_order_number && o.order_number !== params.p_order_number) return false;
        if (params.p_order_status && o.order_status !== params.p_order_status) return false;
        if (normPhone && normalizePhoneDigits(o.customer_phone) !== normPhone) return false;
        return true;
      })
      .slice(0, limit)
      .map((o) => ({
        id: o.id,
        workspaceId: o.workspace_id,
        orderNumber: o.order_number,
        customerName: o.customer_name,
        customerPhone: o.customer_phone,
        customerEmail: o.customer_email ?? null,
        deliveryMethod: o.delivery_method,
        deliveryAddress: o.delivery_address ?? null,
        deliveryFeeXaf: o.delivery_fee_xaf ?? 0,
        subtotalXaf: o.subtotal_xaf ?? 0,
        totalAmountXaf: o.total_amount_xaf ?? 0,
        paymentMethod: o.payment_method,
        paymentStatus: o.payment_status,
        orderStatus: o.order_status,
        notes: o.notes ?? null,
        createdAt: o.created_at,
        items: this.tables.store_order_items
          .filter((oi) => oi.order_id === o.id && oi.workspace_id === wsId)
          .map((oi) => ({
            id: oi.id,
            productId: oi.product_id,
            variantId: oi.variant_id ?? null,
            productTitle: oi.product_title,
            variantTitle: oi.variant_title ?? null,
            sku: oi.sku ?? null,
            quantity: oi.quantity,
            unitPriceXaf: oi.unit_price_xaf,
            totalPriceXaf: oi.total_price_xaf,
          })),
      }));

    return { ok: true, orders };
  }

  private rpcWorkerUpdateStoreOrderStatusSafe(params: Record<string, any>): SimulatorResult<any> {
    const wsId = params.p_workspace_id;
    const order = this.tables.store_orders.find(
      (o) => o.id === params.p_order_id && o.workspace_id === wsId
    );
    if (!order) {
      return { data: null, error: { code: 'P0002', message: `Commande introuvable : ${params.p_order_id}` } };
    }
    if (
      params.p_order_status &&
      !['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled'].includes(params.p_order_status)
    ) {
      return { data: null, error: { code: '22023', message: `Statut de commande invalide : ${params.p_order_status}` } };
    }
    if (
      params.p_payment_status &&
      !['pending_verification', 'paid', 'failed', 'refunded'].includes(params.p_payment_status)
    ) {
      return { data: null, error: { code: '22023', message: `Statut de paiement invalide : ${params.p_payment_status}` } };
    }
    if (order.order_status === 'cancelled' && params.p_order_status && params.p_order_status !== 'cancelled') {
      return { data: null, error: { code: '22023', message: 'Une commande annulee ne peut pas etre reactivee' } };
    }

    if (params.p_order_status === 'cancelled' && order.order_status !== 'cancelled') {
      const items = this.tables.store_order_items.filter(
        (oi) => oi.order_id === order.id && oi.workspace_id === wsId
      );
      for (const item of items) {
        const qty = Number(item.quantity || 0);
        if (item.variant_id) {
          const variant = this.tables.product_variants.find(
            (v) => v.id === item.variant_id && v.workspace_id === wsId && v.track_stock !== false
          );
          if (variant) {
            variant.stock_quantity = Number(variant.stock_quantity || 0) + qty;
            variant.updated_at = this.nowIso();
          }
        } else if (item.product_id) {
          const product = this.tables.products.find(
            (p) => p.id === item.product_id && p.workspace_id === wsId && p.track_stock !== false
          );
          if (product) {
            product.stock_quantity = Number(product.stock_quantity || 0) + qty;
            product.updated_at = this.nowIso();
          }
        }
      }
    }

    if (params.p_order_status) order.order_status = params.p_order_status;
    if (params.p_payment_status) order.payment_status = params.p_payment_status;
    if (params.p_notes !== undefined && params.p_notes !== null) order.notes = params.p_notes;
    order.updated_at = this.nowIso();

    return {
      data: {
        ok: true,
        orderId: order.id,
        workspaceId: wsId,
        orderStatus: order.order_status,
        paymentStatus: order.payment_status,
      },
      error: null,
    };
  }

  private rpcWorkerQueryContacts(params: Record<string, any>): SimulatorRow {
    const wsId = params.p_workspace_id;
    const normPhone = normalizePhoneDigits(params.p_phone);
    const q = String(params.p_query || '').trim().toLowerCase();
    const limit = Math.max(1, Math.min(Number(params.p_limit || 25), 100));

    const contacts = this.tables.contacts
      .filter((c) => {
        if (c.workspace_id !== wsId) return false;
        if (params.p_contact_id && c.id !== params.p_contact_id) return false;
        if (normPhone && normalizePhoneDigits(c.phone_number) !== normPhone) return false;
        if (
          q &&
          !String(c.display_name || '').toLowerCase().includes(q) &&
          !String(c.phone_number || '').toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .slice(0, limit)
      .map((c) => deepClone(c));

    return { ok: true, contacts };
  }

  private rpcWorkerGetWorkspaceByokAgent(params: Record<string, any>): SimulatorRow {
    const wsId = params.p_workspace_id;
    const agent = params.p_agent_id
      ? this.tables.agents.find((a) => a.id === params.p_agent_id && a.workspace_id === wsId)
      : this.tables.agents.find((a) => a.workspace_id === wsId);
    if (!agent) return { ok: false, error: 'agent_not_found' };

    const cred = agent.ai_credential_id
      ? this.tables.ai_credentials.find(
          (c) => c.id === agent.ai_credential_id && c.workspace_id === wsId && c.is_valid !== false
        )
      : this.tables.ai_credentials.find(
          (c) =>
            c.workspace_id === wsId &&
            c.provider === agent.ai_provider &&
            c.is_valid !== false
        );

    return {
      ok: true,
      agent: {
        id: agent.id,
        workspaceId: agent.workspace_id,
        name: agent.name,
        primaryLanguage: agent.primary_language,
        aiProvider: agent.ai_provider,
        aiModel: agent.ai_model,
        aiTemperature: agent.ai_temperature,
        status: agent.status,
      },
      credential: cred
        ? {
            id: cred.id,
            provider: cred.provider,
            encryptedApiKey: cred.encrypted_api_key,
          }
        : null,
    };
  }

  private rpcWorkerQueryWorkspaceBusinessData(params: Record<string, any>): SimulatorResult<any> {
    const wsId = params.p_workspace_id;
    const entity = params.p_entity || params.p_table;
    const filters = (params.p_filters || {}) as Record<string, any>;
    const limit = Math.max(1, Math.min(Number(params.p_limit || 25), 100));

    if (entity === 'products') {
      return {
        data: this.rpcWorkerQueryProducts({
          p_workspace_id: wsId,
          p_query: filters.query ?? null,
          p_only_active: filters.onlyActive ?? true,
          p_in_stock_only: filters.inStockOnly ?? false,
          p_limit: limit,
        }),
        error: null,
      };
    }

    if (entity === 'store_orders') {
      return {
        data: this.rpcWorkerQueryStoreOrders({
          p_workspace_id: wsId,
          p_order_id: filters.orderId ?? null,
          p_order_number: filters.orderNumber ?? null,
          p_customer_phone: filters.customerPhone ?? null,
          p_order_status: filters.orderStatus ?? null,
          p_limit: limit,
        }),
        error: null,
      };
    }

    if (entity === 'contacts') {
      return {
        data: this.rpcWorkerQueryContacts({
          p_workspace_id: wsId,
          p_contact_id: filters.contactId ?? null,
          p_phone: filters.phone ?? null,
          p_query: filters.query ?? null,
          p_limit: limit,
        }),
        error: null,
      };
    }

    if (entity === 'conversations') {
      const conversations = this.tables.conversations
        .filter((c) => {
          const agent = this.tables.agents.find((a) => a.id === c.agent_id && a.workspace_id === wsId);
          if (!agent) return false;
          if (filters.conversationId && c.id !== filters.conversationId) return false;
          if (filters.contactId && c.contact_id !== filters.contactId) return false;
          return true;
        })
        .slice(0, limit)
        .map((c) => {
          const ct = this.tables.contacts.find((ctRow) => ctRow.id === c.contact_id);
          return {
            id: c.id,
            agent_id: c.agent_id,
            contact_id: c.contact_id,
            control_mode: c.control_mode,
            preferred_language: c.preferred_language ?? null,
            last_message_at: c.last_message_at,
            unread_count: c.unread_count,
            contact_phone: ct?.phone_number ?? null,
            contact_name: ct?.display_name ?? null,
          };
        });
      return { data: { ok: true, conversations }, error: null };
    }

    if (entity === 'messages') {
      const messages = this.tables.messages
        .filter((m) => {
          const conv = this.tables.conversations.find((c) => c.id === m.conversation_id);
          if (!conv) return false;
          const agent = this.tables.agents.find((a) => a.id === conv.agent_id && a.workspace_id === wsId);
          if (!agent) return false;
          if (filters.conversationId && m.conversation_id !== filters.conversationId) return false;
          return true;
        })
        .slice(0, limit)
        .map((m) => ({
          id: m.id,
          conversation_id: m.conversation_id,
          wa_message_id: m.wa_message_id,
          sender_type: m.sender_type,
          message_type: m.message_type,
          content: m.content,
          delivery_status: m.delivery_status,
          created_at: m.created_at,
        }));
      return { data: { ok: true, messages }, error: null };
    }

    return {
      data: null,
      error: { code: '42501', message: `Unsupported business entity: ${entity}` },
    };
  }

  private rpcWorkerOperatorCheckPermission(params: Record<string, any>): boolean {
    const perm = this.tables.agent_permissions.find(
      (p) =>
        p.workspace_id === params.p_workspace_id &&
        p.agent_id === params.p_agent_id &&
        p.permission_key === params.p_permission_key
    );
    return perm !== undefined ? Boolean(perm.is_allowed) : true;
  }

  private rpcWorkerOperatorSetPermission(params: Record<string, any>): SimulatorRow {
    let perm = this.tables.agent_permissions.find(
      (p) =>
        p.agent_id === params.p_agent_id &&
        p.permission_key === params.p_permission_key
    );
    if (perm) {
      perm.is_allowed = Boolean(params.p_is_allowed);
      perm.updated_at = this.nowIso();
    } else {
      perm = {
        id: crypto.randomUUID(),
        workspace_id: params.p_workspace_id,
        agent_id: params.p_agent_id,
        permission_key: params.p_permission_key,
        is_allowed: Boolean(params.p_is_allowed),
        created_at: this.nowIso(),
        updated_at: this.nowIso(),
      };
      this.tables.agent_permissions.push(perm);
    }
    return { ok: true, permission: deepClone(perm) };
  }

  private rpcWorkerOperatorGetAgentPermissions(params: Record<string, any>): SimulatorRow {
    const perms = this.tables.agent_permissions
      .filter((p) => p.workspace_id === params.p_workspace_id && p.agent_id === params.p_agent_id)
      .map((p) => deepClone(p));
    return { ok: true, permissions: perms };
  }

  private rpcWorkerOperatorUpsertMemory(params: Record<string, any>): SimulatorRow {
    let mem = this.tables.agent_memory.find(
      (m) => m.agent_id === params.p_agent_id && m.key === params.p_key
    );
    if (mem) {
      mem.value = params.p_value;
      mem.category = params.p_category || 'general';
      mem.confidence = params.p_confidence ?? 1.0;
      mem.updated_at = this.nowIso();
    } else {
      mem = {
        id: crypto.randomUUID(),
        workspace_id: params.p_workspace_id,
        agent_id: params.p_agent_id,
        category: params.p_category || 'general',
        key: params.p_key,
        value: params.p_value,
        confidence: params.p_confidence ?? 1.0,
        created_at: this.nowIso(),
        updated_at: this.nowIso(),
      };
      this.tables.agent_memory.push(mem);
    }
    return { ok: true, memory: deepClone(mem) };
  }

  private rpcWorkerOperatorQueryMemories(params: Record<string, any>): SimulatorRow {
    const memories = this.tables.agent_memory
      .filter(
        (m) =>
          m.workspace_id === params.p_workspace_id &&
          m.agent_id === params.p_agent_id &&
          (!params.p_category || m.category === params.p_category)
      )
      .slice(0, params.p_limit || 20)
      .map((m) => deepClone(m));
    return { ok: true, memories };
  }

  private rpcWorkerOperatorDelegateTask(params: Record<string, any>): SimulatorRow {
    const reqPerm = this.tables.agent_permissions.find(
      (p) =>
        p.workspace_id === params.p_workspace_id &&
        p.agent_id === params.p_requester_agent_id &&
        p.permission_key === 'delegate:agent'
    );
    if (reqPerm && reqPerm.is_allowed === false) {
      return { ok: false, error: 'permission_denied', message: 'Délégation interdite' };
    }

    const requester = this.tables.agents.find((a) => a.id === params.p_requester_agent_id);
    const executor = this.tables.agents.find((a) => a.id === params.p_executor_agent_id);

    const delegation = {
      id: crypto.randomUUID(),
      workspace_id: params.p_workspace_id,
      requester_agent_id: params.p_requester_agent_id,
      executor_agent_id: params.p_executor_agent_id,
      mission_id: params.p_parent_mission_id || null,
      goal: params.p_goal,
      context_payload: params.p_context || {},
      status: 'pending',
      result_payload: null,
      error_message: null,
      created_at: this.nowIso(),
      completed_at: null,
    };
    this.tables.agent_delegations.push(delegation);

    return {
      ok: true,
      delegation: deepClone(delegation),
      requesterName: requester?.name || 'Agent Demandeur',
      executorName: executor?.name || 'Agent Exécutant',
    };
  }

  private rpcWorkerOperatorCompleteDelegation(params: Record<string, any>): SimulatorRow {
    const d = this.tables.agent_delegations.find(
      (del) => del.id === params.p_delegation_id && del.workspace_id === params.p_workspace_id
    );
    if (!d) return { ok: false, error: 'delegation_not_found' };
    d.status = params.p_status;
    d.result_payload = params.p_result_payload || null;
    d.error_message = params.p_error_message || null;
    if (['completed', 'failed', 'rejected'].includes(params.p_status)) {
      d.completed_at = this.nowIso();
    }
    return { ok: true, delegation: deepClone(d) };
  }

  private rpcWorkerOperatorUpdateContact(params: Record<string, any>): SimulatorRow {
    const contact = this.tables.contacts.find(
      (c) => c.id === params.p_contact_id && c.workspace_id === params.p_workspace_id
    );
    if (!contact) return { ok: false, error: 'contact_not_found' };
    if (params.p_display_name) contact.display_name = params.p_display_name;
    if (params.p_phone_number) contact.phone_number = params.p_phone_number;
    contact.updated_at = this.nowIso();
    return { ok: true, contact: deepClone(contact) };
  }
}

