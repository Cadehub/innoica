import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { supabaseMock, dispatchLLMCallMock } = vi.hoisted(() => ({
  supabaseMock: {
    rpc: vi.fn(),
    from: vi.fn(),
  },
  dispatchLLMCallMock: vi.fn(),
}));

vi.mock('@innoica/database', () => ({
  createWorkerSupabaseClient: vi.fn(() => supabaseMock),
}));

vi.mock('@innoica/shared/server', async () => {
  const actual = await vi.importActual<any>('@innoica/shared/server');
  return {
    ...actual,
    decryptSecret: vi.fn(() => 'gsk_test_key'),
  };
});

vi.mock('../adapters/index.js', () => ({
  dispatchLLMCall: dispatchLLMCallMock,
}));

import { AIOrchestrator } from '../orchestrator.js';

function setupOrchestratorRpcMocks() {
  supabaseMock.rpc.mockImplementation(async (fnName: string) => {
    if (fnName === 'worker_get_ai_context') {
      return {
        data: {
          ok: true,
          agent: {
            id: 'agent-1',
            workspace_id: 'ws-1',
            name: 'Bot Test',
            status: 'connected',
            ai_provider: 'groq',
            ai_model: 'openai/gpt-oss-120b',
            ai_temperature: 0.7,
            primary_language: 'fr',
            system_prompt: 'Tu es un assistant utile.',
          },
          conversation: {
            id: 'conv-1',
            control_mode: 'ai_active',
            preferred_language: 'fr',
          },
          credential: {
            encrypted_api_key: 'enc_key',
          },
          plan: {
            plan_slug: 'pro',
            has_watermark: false,
            subscription_status: 'active',
          },
          settings: {},
          history: [],
          knowledgeChunks: [],
          contactMemories: [],
          conversationMemories: [],
        },
        error: null,
      };
    }
    if (fnName === 'reserve_ai_reply_quota') {
      return {
        data: { allowed: true, hasWatermark: false },
        error: null,
      };
    }
    if (fnName === 'worker_check_control_mode') {
      return { data: 'ai_active', error: null };
    }
    return { data: { ok: true }, error: null };
  });

  supabaseMock.from.mockReturnValue({
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue({ data: [], error: null }),
    single: vi.fn().mockResolvedValue({ data: null, error: null }),
  });
}

describe('AIOrchestrator slash-command [NO_REPLY] override', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ messageId: 'WA-SENT-1' }),
    });
    setupOrchestratorRpcMocks();
    dispatchLLMCallMock.mockResolvedValue('[NO_REPLY]');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('overrides [NO_REPLY] for leading /aide command', async () => {
    const orchestrator = new AIOrchestrator('http://wa-worker:4001');
    const res = await orchestrator.generateAndSendResponse({
      agentId: 'agent-1',
      conversationId: 'conv-1',
      contactPhoneNumber: '+237654016097',
      replyJid: '120363000000000001@g.us',
      incomingMessage: '/aide',
      isGroup: true,
    });

    expect(res.success).toBe(true);
    expect(res.abortedReason).toBeUndefined();
    expect(res.reply).toContain('/boost');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('overrides [NO_REPLY] for whitespace-preceded /services command inside group formatted message', async () => {
    const orchestrator = new AIOrchestrator('http://wa-worker:4001');
    const res = await orchestrator.generateAndSendResponse({
      agentId: 'agent-1',
      conversationId: 'conv-1',
      contactPhoneNumber: '+237654016097',
      replyJid: '120363000000000001@g.us',
      incomingMessage: '[Message dans le groupe WhatsApp "Darling n I"]\nSalut /services svp',
      isGroup: true,
    });

    expect(res.success).toBe(true);
    expect(res.abortedReason).toBeUndefined();
    expect(res.reply).not.toBe('[NO_REPLY]');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('keeps [NO_REPLY] silent for non-command text or URL path containing /aide', async () => {
    const orchestrator = new AIOrchestrator('http://wa-worker:4001');
    const res = await orchestrator.generateAndSendResponse({
      agentId: 'agent-1',
      conversationId: 'conv-1',
      contactPhoneNumber: '+237654016097',
      replyJid: '120363000000000001@g.us',
      incomingMessage: 'Regarde https://example.com/aide pour voir',
      isGroup: true,
    });

    expect(res.success).toBe(true);
    expect(res.reply).toBe('[NO_REPLY]');
    expect(res.abortedReason).toBe('group_unrelated_no_reply');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
