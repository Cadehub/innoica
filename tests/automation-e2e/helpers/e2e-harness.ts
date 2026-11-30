import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { AIProvider } from '@innoica/shared';
import { encryptSecret } from '@innoica/shared/server';
import {
  DEFAULT_SIMULATOR_SERVICE_ROLE_KEY,
  DEFAULT_SIMULATOR_WORKER_SECRET,
  SupabaseSimulator,
  type SupabaseSimulatorOptions,
} from './supabase-simulator.js';
import { BaileysStub, type BaileysStubOptions } from './baileys-stub.js';
import {
  LlmStub,
  TEST_ENCRYPTION_MASTER_KEY,
  type LlmStubOptions,
} from './llm-stub.js';

export const REPO_ROOT = path.resolve(__dirname, '../../..');

export type ExecutionStatus =
  | 'draft'
  | 'ready'
  | 'running'
  | 'waiting_event'
  | 'waiting_human'
  | 'paused'
  | 'retrying'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'expired';

export type InterlocutorRole =
  | 'client'
  | 'fournisseur'
  | 'responsable'
  | 'collaborateur'
  | 'transporteur';

export interface EngineAvailability {
  sharedContracts: boolean;
  databaseMigration: boolean;
  workspaceMemberRole: boolean;
  llmAdaptersV2: boolean;
  interpreter: boolean;
  toolRegistry: boolean;
  orchestratorEngine: boolean;
  eventRouter: boolean;
  scheduler: boolean;
  aiRuntimeEngineRoutes: boolean;
  whatsappEngineHook: boolean;
  webApiRoutes: boolean;
  webUiPages: boolean;
  docs: boolean;
}

export interface E2EHarnessEnv {
  NODE_ENV: string;
  ENCRYPTION_MASTER_KEY: string;
  WORKER_INTERNAL_SECRET: string;
  NEXT_PUBLIC_SUPABASE_URL: string;
  SUPABASE_URL: string;
  NEXT_PUBLIC_SUPABASE_ANON_KEY: string;
  SUPABASE_ANON_KEY: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  WHATSAPP_WORKER_URL: string;
  AI_RUNTIME_URL: string;
  SPEECH_WORKER_URL: string;
  NEXT_PUBLIC_APP_URL: string;
}

export interface E2EHarnessOptions {
  supabase?: SupabaseSimulatorOptions;
  baileys?: BaileysStubOptions;
  llm?: LlmStubOptions;
  envOverrides?: Partial<E2EHarnessEnv>;
  mountMocks?: boolean;
  defaultUserId?: string;
}

export interface SeedWorkspaceFixtureInput {
  workspaceId?: string;
  workspaceName?: string;
  workspaceSlug?: string;
  ownerUserId?: string;
  ownerEmail?: string;
  ownerFullName?: string;
  memberRole?: 'owner' | 'admin' | 'member' | 'agent';
  planSlug?: 'free' | 'agent' | 'starter' | 'commerce';
  agentId?: string;
  agentName?: string;
  agentPhone?: string;
  agentLanguage?: 'fr' | 'en';
  aiProvider?: AIProvider;
  aiModel?: string;
  rawApiKey?: string;
}

export interface SeedWorkspaceFixtureResult {
  workspaceId: string;
  ownerUserId: string;
  agentId: string;
  credentialId: string;
  encryptedApiKey: string;
  plainApiKey: string;
}

export interface ProbeResult<T = Record<string, any>> {
  available: boolean;
  absPath: string | null;
  mod: T | null;
  error?: string;
}

function resolveWorkspaceFile(relBase: string): string | null {
  const candidates = [
    relBase,
    `${relBase}.ts`,
    `${relBase}.tsx`,
    `${relBase}.js`,
    path.join(relBase, 'index.ts'),
    path.join(relBase, 'route.ts'),
  ];
  for (const rel of candidates) {
    const abs = path.resolve(REPO_ROOT, rel);
    if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
      return abs;
    }
  }
  return null;
}

function toPosixRelative(absPath: string): string {
  const rel = path.relative(__dirname, absPath).replace(/\\/g, '/');
  return rel.startsWith('.') ? rel : `./${rel}`;
}

function readTextIfExists(relPath: string): string {
  const abs = path.resolve(REPO_ROOT, relPath);
  if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) return '';
  return fs.readFileSync(abs, 'utf8');
}

function hasAnyFilesInDir(relDir: string, extFilter?: string[]): boolean {
  const absDir = path.resolve(REPO_ROOT, relDir);
  if (!fs.existsSync(absDir) || !fs.statSync(absDir).isDirectory()) return false;
  const entries = fs.readdirSync(absDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (hasAnyFilesInDir(path.join(relDir, entry.name), extFilter)) return true;
    } else if (entry.isFile()) {
      if (!extFilter || extFilter.some((ext) => entry.name.endsWith(ext))) {
        return true;
      }
    }
  }
  return false;
}

export function inspectAvailability(): EngineAvailability {
  const sharedTypesExists = Boolean(resolveWorkspaceFile('packages/shared/src/types/automation-engine'));
  const sharedSchemasExists = Boolean(resolveWorkspaceFile('packages/shared/src/schemas/automation-engine'));
  const migrationExists =
    fs.existsSync(path.resolve(REPO_ROOT, 'packages/database/migrations')) &&
    fs
      .readdirSync(path.resolve(REPO_ROOT, 'packages/database/migrations'))
      .some((f) => f.startsWith('20261121000015_') && f.endsWith('.sql'));

  const workspaceSrc = readTextIfExists('apps/web/src/lib/workspace.ts');
  const openrouterSrc = readTextIfExists('services/ai-runtime/src/adapters/openrouter.ts');
  const aiServerSrc = readTextIfExists('services/ai-runtime/src/server.ts');
  const waHandlerSrc = readTextIfExists('services/whatsapp-worker/src/handlers/message-handler.ts');

  return {
    sharedContracts: sharedTypesExists && sharedSchemasExists,
    databaseMigration: migrationExists,
    workspaceMemberRole: workspaceSrc.includes('memberRole'),
    llmAdaptersV2: openrouterSrc.includes('responseFormat'),
    interpreter: Boolean(resolveWorkspaceFile('services/ai-runtime/src/engine/interpreter')),
    toolRegistry: Boolean(resolveWorkspaceFile('services/ai-runtime/src/engine/tool-registry')),
    orchestratorEngine: Boolean(resolveWorkspaceFile('services/ai-runtime/src/engine/orchestrator-engine')),
    eventRouter: Boolean(resolveWorkspaceFile('services/ai-runtime/src/engine/event-router')),
    scheduler: Boolean(resolveWorkspaceFile('services/ai-runtime/src/engine/scheduler')),
    aiRuntimeEngineRoutes: aiServerSrc.includes('/api/engine/'),
    whatsappEngineHook: waHandlerSrc.includes('route-event'),
    webApiRoutes: hasAnyFilesInDir('apps/web/src/app/api/automation-engine', ['.ts']),
    webUiPages: hasAnyFilesInDir('apps/web/src/app/[locale]/(dashboard)/automation', ['.ts', '.tsx']),
    docs: hasAnyFilesInDir('docs/automation', ['.md']),
  };
}

export async function probeModule<T = Record<string, any>>(
  relPaths: string | string[]
): Promise<ProbeResult<T>> {
  const candidates = Array.isArray(relPaths) ? relPaths : [relPaths];
  for (const candidate of candidates) {
    const absPath = resolveWorkspaceFile(candidate);
    if (!absPath) continue;
    try {
      const spec = toPosixRelative(absPath);
      const mod = (await import(/* @vite-ignore */ spec)) as T;
      return { available: true, absPath, mod };
    } catch (err: any) {
      return {
        available: false,
        absPath,
        mod: null,
        error: err?.message || String(err),
      };
    }
  }
  return { available: false, absPath: null, mod: null, error: 'Module not found on disk' };
}

export function createE2EHarness(options?: E2EHarnessOptions) {
  const env: E2EHarnessEnv = {
    NODE_ENV: 'test',
    ENCRYPTION_MASTER_KEY: TEST_ENCRYPTION_MASTER_KEY,
    WORKER_INTERNAL_SECRET:
      options?.supabase?.workerSecret || DEFAULT_SIMULATOR_WORKER_SECRET,
    NEXT_PUBLIC_SUPABASE_URL: 'https://test-supabase-url.supabase.co',
    SUPABASE_URL: 'https://test-supabase-url.supabase.co',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: 'dummy-test-anon-key',
    SUPABASE_ANON_KEY: 'dummy-test-anon-key',
    SUPABASE_SERVICE_ROLE_KEY:
      options?.supabase?.serviceRoleKey || DEFAULT_SIMULATOR_SERVICE_ROLE_KEY,
    WHATSAPP_WORKER_URL: options?.baileys?.baseUrl || 'http://localhost:4001',
    AI_RUNTIME_URL: 'http://localhost:4002',
    SPEECH_WORKER_URL: 'http://localhost:4004',
    NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
    ...options?.envOverrides,
  };

  const savedEnv = new Map<string, string | undefined>();
  for (const [k, v] of Object.entries(env)) {
    savedEnv.set(k, process.env[k]);
    process.env[k] = v;
  }

  const db = new SupabaseSimulator({
    workerSecret: env.WORKER_INTERNAL_SECRET,
    serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY,
    ...options?.supabase,
  });

  const baileys = new BaileysStub({
    baseUrl: env.WHATSAPP_WORKER_URL,
    ...options?.baileys,
  });

  const llm = new LlmStub(options?.llm);

  let activeUserId: string | null = options?.defaultUserId ?? null;
  let aiRuntimeServer: FastifyInstance | null = null;
  let workerServer: FastifyInstance | null = null;
  let mocksMounted = false;

  const isInsideVitest = Boolean(process.env.VITEST || (globalThis as any).__vitest_worker__);
  const shouldMountMocks = options?.mountMocks ?? isInsideVitest;

  if (shouldMountMocks) {
    vi.resetModules();
    vi.doMock('@innoica/database', () => ({
      getSupabaseUrl: () => env.SUPABASE_URL,
      getSupabaseAnonKey: () => env.SUPABASE_ANON_KEY,
      getSupabaseServiceRoleKey: () => env.SUPABASE_SERVICE_ROLE_KEY,
      createBrowserSupabaseClient: () => db.asAnonClient(),
      createWorkerSupabaseClient: () => db.asWorkerClient(),
    }));
    vi.doMock('@/lib/supabase/server', () => ({
      createClient: async () =>
        activeUserId ? db.asUserClient(activeUserId) : db.asAnonClient(),
    }));
    vi.doMock('next/headers', () => ({
      cookies: async () => ({
        getAll: () => [],
        get: () => undefined,
        set: () => undefined,
        delete: () => undefined,
      }),
      headers: async () => new Headers(),
    }));
    mocksMounted = true;
  }

  const getAIRuntimeServer = async (): Promise<FastifyInstance> => {
    if (aiRuntimeServer) return aiRuntimeServer;

    const serverProbe = await probeModule<any>('services/ai-runtime/src/server');
    const orchProbe = await probeModule<any>('services/ai-runtime/src/orchestrator');
    if (!serverProbe.available || !serverProbe.mod || !orchProbe.available || !orchProbe.mod) {
      throw new Error(
        `[E2E Harness] Unable to load ai-runtime server/orchestrator: ${serverProbe.error || orchProbe.error}`
      );
    }

    const orchestrator = new orchProbe.mod.AIOrchestrator(env.WHATSAPP_WORKER_URL);
    if ((orchestrator as any).supabase !== undefined) {
      (orchestrator as any).supabase = db.asWorkerClient();
    }

    // Attempt to probe engine modules if M3 has landed
    const engineDeps: Record<string, unknown> = {};
    const engineKeys = [
      ['interpreter', 'services/ai-runtime/src/engine/interpreter'],
      ['toolRegistry', 'services/ai-runtime/src/engine/tool-registry'],
      ['orchestratorEngine', 'services/ai-runtime/src/engine/orchestrator-engine'],
      ['eventRouter', 'services/ai-runtime/src/engine/event-router'],
      ['scheduler', 'services/ai-runtime/src/engine/scheduler'],
    ] as const;
    for (const [key, rel] of engineKeys) {
      const p = await probeModule<any>(rel);
      if (p.available && p.mod) {
        engineDeps[key] = p.mod;
      }
    }

    const createServer = serverProbe.mod.createAIRuntimeServer;
    aiRuntimeServer =
      Object.keys(engineDeps).length > 0
        ? createServer(orchestrator, engineDeps)
        : createServer(orchestrator);
    return aiRuntimeServer!;
  };

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

    const baileysRes = baileys.handleFetch(input, init);
    if (baileysRes) return baileysRes;

    const llmRes = llm.handleFetch(input, init);
    if (llmRes) return llmRes;

    if (urlStr.startsWith(env.AI_RUNTIME_URL)) {
      const server = await getAIRuntimeServer();
      const u = new URL(urlStr);
      const headersRecord: Record<string, string> = {};
      new Headers(init?.headers).forEach((v, k) => {
        headersRecord[k] = v;
      });
      const payload = init?.body ? String(init.body) : undefined;
      const injected = await server.inject({
        method: (init?.method || 'GET').toUpperCase() as any,
        url: `${u.pathname}${u.search}`,
        headers: headersRecord,
        payload,
      });
      const resHeaders = new Headers();
      for (const [k, v] of Object.entries(injected.headers)) {
        if (Array.isArray(v)) {
          for (const item of v) resHeaders.append(k, String(item));
        } else if (v !== undefined) {
          resHeaders.set(k, String(v));
        }
      }
      return new Response(injected.body, {
        status: injected.statusCode,
        headers: resHeaders,
      });
    }

    if (urlStr.startsWith(env.SUPABASE_URL)) {
      return db.handleRestOrRpc(input, init);
    }

    throw new Error(`[E2E Harness] Blocked unexpected outbound fetch to external URL: ${urlStr}`);
  };

  const availability = inspectAvailability();

  const requireAvailable = (flag: keyof EngineAvailability, context?: string): void => {
    const current = inspectAvailability();
    if (!current[flag]) {
      throw new Error(
        `[E2E Harness] Required module "${flag}" is not yet available${context ? ` (${context})` : ''}.`
      );
    }
  };

  const seedWorkspace = (fixture?: SeedWorkspaceFixtureInput): SeedWorkspaceFixtureResult => {
    const workspaceId = fixture?.workspaceId || crypto.randomUUID();
    const ownerUserId = fixture?.ownerUserId || crypto.randomUUID();
    const agentId = fixture?.agentId || crypto.randomUUID();
    const credentialId = crypto.randomUUID();
    const planSlug = fixture?.planSlug || 'commerce';
    const provider = fixture?.aiProvider || 'groq';
    const plainApiKey =
      fixture?.rawApiKey ||
      (provider === 'groq' ? 'gsk_e2e_seed_key_1234567890' : 'sk-e2e-seed-key-1234567890');
    const encryptedApiKey = encryptSecret(
      plainApiKey,
      Buffer.from(env.ENCRYPTION_MASTER_KEY, 'hex')
    );

    const existingPlan = db.snapshot().plans.find((p) => p.slug === planSlug);
    const planId = existingPlan?.id || 'plan-commerce-default';

    db.seed({
      profiles: [
        {
          id: ownerUserId,
          email: fixture?.ownerEmail || `owner-${ownerUserId.slice(0, 6)}@innoica.test`,
          full_name: fixture?.ownerFullName || 'E2E Workspace Owner',
          avatar_url: null,
          is_super_admin: false,
          account_status: 'active',
        },
      ],
      workspaces: [
        {
          id: workspaceId,
          name: fixture?.workspaceName || 'E2E Workspace',
          slug: fixture?.workspaceSlug || `e2e-ws-${workspaceId.slice(0, 8)}`,
          owner_id: ownerUserId,
          plan_id: planId,
          status: 'active',
        },
      ],
      workspace_members: [
        {
          workspace_id: workspaceId,
          user_id: ownerUserId,
          role: fixture?.memberRole || 'owner',
        },
      ],
      subscriptions: [
        {
          workspace_id: workspaceId,
          plan_id: planId,
          billing_cycle: 'monthly',
          status: 'active',
          current_period_start: new Date().toISOString(),
          current_period_end: new Date(Date.now() + 30 * 86400_000).toISOString(),
        },
      ],
      ai_credentials: [
        {
          id: credentialId,
          workspace_id: workspaceId,
          provider,
          label: `E2E ${provider}`,
          encrypted_api_key: encryptedApiKey,
          key_hint: `${plainApiKey.slice(0, 4)}...${plainApiKey.slice(-4)}`,
          is_valid: true,
        },
      ],
      agents: [
        {
          id: agentId,
          workspace_id: workspaceId,
          name: fixture?.agentName || 'E2E Agent',
          description: 'E2E Test Agent',
          primary_language: fixture?.agentLanguage || 'fr',
          system_prompt: 'Vous etes un assistant metier INNOICA.',
          personality_traits: ['professionnel'],
          status: 'active',
          is_memory_enabled: true,
          ai_credential_id: credentialId,
          ai_provider: provider,
          ai_model:
            fixture?.aiModel ||
            (provider === 'groq'
              ? 'openai/gpt-oss-120b'
              : provider === 'gemini'
                ? 'gemini-2.0-flash'
                : 'gpt-4o-mini'),
          ai_temperature: 0.2,
        },
      ],
      whatsapp_connections: [
        {
          workspace_id: workspaceId,
          agent_id: agentId,
          phone_number: fixture?.agentPhone || '+237690000000',
          status: 'connected',
          pairing_code: null,
        },
      ],
    });

    if (!activeUserId) {
      activeUserId = ownerUserId;
    }

    return {
      workspaceId,
      ownerUserId,
      agentId,
      credentialId,
      encryptedApiKey,
      plainApiKey,
    };
  };

  return {
    db,
    baileys,
    llm,
    env,
    availability,
    inspectAvailability,
    requireAvailable,
    repoRoot: REPO_ROOT,
    existsInRepo: (relPath: string) => fs.existsSync(path.resolve(REPO_ROOT, relPath)),
    readRepoFile: (relPath: string) => fs.readFileSync(path.resolve(REPO_ROOT, relPath), 'utf8'),
    seedWorkspace,
    loadShared: async () => probeModule<any>('packages/shared/src/index'),
    runtime: {
      getServer: getAIRuntimeServer,
      inject: async (opts: {
        method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
        url: string;
        payload?: unknown;
        headers?: Record<string, string>;
      }) => {
        const server = await getAIRuntimeServer();
        return server.inject({
          method: opts.method,
          url: opts.url,
          headers: opts.headers,
          payload: opts.payload as any,
        });
      },
      resetInProcessInstances: async () => {
        if (aiRuntimeServer) {
          await aiRuntimeServer.close();
          aiRuntimeServer = null;
        }
        db.releaseAllJobLocks();
      },
      loadAdapters: async () => probeModule<any>('services/ai-runtime/src/adapters/index'),
      loadEngineModules: async () => {
        const [interpreter, toolRegistry, orchestratorEngine, eventRouter, scheduler, supabaseRpc] =
          await Promise.all([
            probeModule<any>('services/ai-runtime/src/engine/interpreter'),
            probeModule<any>('services/ai-runtime/src/engine/tool-registry'),
            probeModule<any>('services/ai-runtime/src/engine/orchestrator-engine'),
            probeModule<any>('services/ai-runtime/src/engine/event-router'),
            probeModule<any>('services/ai-runtime/src/engine/scheduler'),
            probeModule<any>('services/ai-runtime/src/engine/supabase-rpc'),
          ]);
        return {
          interpreter,
          toolRegistry,
          orchestratorEngine,
          eventRouter,
          scheduler,
          supabaseRpc,
        };
      },
    },
    worker: {
      createMessageHandler: async (opts?: Record<string, unknown>) => {
        const probe = await probeModule<any>('services/whatsapp-worker/src/handlers/message-handler');
        if (!probe.available || !probe.mod) {
          throw new Error(`[E2E Harness] Unable to load WhatsAppMessageHandler: ${probe.error}`);
        }
        const handler = new probe.mod.WhatsAppMessageHandler(env.AI_RUNTIME_URL, opts);
        (handler as any).supabase = db.asWorkerClient();
        return handler;
      },
      getServer: async () => {
        if (workerServer) return workerServer;
        const probe = await probeModule<any>('services/whatsapp-worker/src/server');
        if (!probe.available || !probe.mod) {
          throw new Error(`[E2E Harness] Unable to load whatsapp-worker server: ${probe.error}`);
        }
        workerServer = probe.mod.createWorkerServer(baileys.createSessionManagerMock());
        return workerServer!;
      },
    },
    web: {
      setActiveUser: (userId: string | null) => {
        activeUserId = userId;
      },
      getActiveUser: () => activeUserId,
      importApiRoute: async (routeRelPath: string) => {
        const cleaned = routeRelPath.replace(/^\/+/, '');
        const candidates = [
          `apps/web/src/app/api/automation-engine/${cleaned}/route`,
          `apps/web/src/app/api/automation-engine/${cleaned}`,
          `apps/web/src/app/api/${cleaned}/route`,
          `apps/web/src/app/api/${cleaned}`,
        ];
        return probeModule<any>(candidates);
      },
      callApiRoute: async (
        routeRelPath: string,
        method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
        callOpts?: {
          url?: string;
          body?: unknown;
          userId?: string | null;
          params?: Record<string, string>;
          headers?: Record<string, string>;
        }
      ): Promise<Response> => {
        if (callOpts && 'userId' in callOpts) {
          activeUserId = callOpts.userId ?? null;
        }
        const cleaned = routeRelPath.replace(/^\/+/, '');
        const probe = await probeModule<any>([
          `apps/web/src/app/api/automation-engine/${cleaned}/route`,
          `apps/web/src/app/api/automation-engine/${cleaned}`,
          `apps/web/src/app/api/${cleaned}/route`,
          `apps/web/src/app/api/${cleaned}`,
        ]);
        if (!probe.available || !probe.mod) {
          throw new Error(
            `[E2E Harness] API route "${routeRelPath}" not available: ${probe.error}`
          );
        }
        const handler = probe.mod[method];
        if (typeof handler !== 'function') {
          throw new Error(
            `[E2E Harness] API route "${routeRelPath}" does not export ${method}()`
          );
        }
        const targetUrl =
          callOpts?.url || `${env.NEXT_PUBLIC_APP_URL}/api/automation-engine/${cleaned}`;
        const reqInit: { method: string; headers: Record<string, string>; body?: string } = {
          method,
          headers: {
            'Content-Type': 'application/json',
            ...(callOpts?.headers || {}),
          },
        };
        if (callOpts?.body !== undefined && method !== 'GET') {
          reqInit.body = JSON.stringify(callOpts.body);
        }
        const nextServerPath = path.resolve(
          REPO_ROOT,
          'apps/web/node_modules/next/server.js'
        );
        const nextServerMod = fs.existsSync(nextServerPath)
          ? await import(/* @vite-ignore */ toPosixRelative(nextServerPath))
          : await import('next/server');
        const NextReqCtor = nextServerMod.NextRequest;
        const req = new NextReqCtor(targetUrl, reqInit);
        return handler(req, { params: Promise.resolve(callOpts?.params || {}) });
      },
    },
    cleanup: async () => {
      globalThis.fetch = originalFetch;

      if (aiRuntimeServer) {
        await aiRuntimeServer.close();
        aiRuntimeServer = null;
      }
      if (workerServer) {
        await workerServer.close();
        workerServer = null;
      }

      if (mocksMounted) {
        vi.doUnmock('@innoica/database');
        vi.doUnmock('@/lib/supabase/server');
        vi.doUnmock('next/headers');
        mocksMounted = false;
      }

      for (const [k, prev] of savedEnv.entries()) {
        if (prev === undefined) {
          delete process.env[k];
        } else {
          process.env[k] = prev;
        }
      }
    },
  };
}
