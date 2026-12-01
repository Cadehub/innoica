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

  it('keeps [NO_REPLY] silent even when incomingMessage has the full group wrapper mentioning (/boost, /goal, aide, services)', async () => {
    const orchestrator = new AIOrchestrator('http://wa-worker:4001');
    const wrappedOffTopic =
      `[Message dans le groupe WhatsApp "Darling n I" de la part de Membre (+237654016097)]\n` +
      `On mange quoi ce soir ?\n` +
      `[Consignes spécifiques du groupe] : Répondre à tout les messages dès que nécessaire ainsi que les salutations\n` +
      `(Consigne: Tu réponds dans le groupe WhatsApp en citant nativement le message ci-dessus. Si le message est une commande (/boost, /goal, aide, services) ou s'adresse directement à toi, réponds avec précision et enthousiasme. Si c'est une discussion privée hors-sujet entre d'autres membres, réponds strictement [NO_REPLY]. Si tu réponds, formule une réponse concise, directe et polie en 1 à 3 phrases).`;

    const res = await orchestrator.generateAndSendResponse({
      agentId: 'agent-1',
      conversationId: 'conv-1',
      contactPhoneNumber: '+237654016097',
      replyJid: '120363000000000001@g.us',
      incomingMessage: wrappedOffTopic,
      isGroup: true,
    });

    expect(res.success).toBe(true);
    expect(res.reply).toBe('[NO_REPLY]');
    expect(res.abortedReason).toBe('group_unrelated_no_reply');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('dispatches the matching /goal and /aide fallbacks (NOT /boost) when wrapped in group prompt footer', async () => {
    const orchestrator = new AIOrchestrator('http://wa-worker:4001');
    const footer = `\n(Consigne: Si le message est une commande (/boost, /goal, aide, services) réponds avec enthousiasme.)`;

    const goalRes = await orchestrator.generateAndSendResponse({
      agentId: 'agent-1',
      conversationId: 'conv-1',
      contactPhoneNumber: '+237654016097',
      replyJid: '120363000000000001@g.us',
      incomingMessage: `[Message dans le groupe WhatsApp "Darling n I" de la part de Membre]\n/goal${footer}`,
      rawIncomingMessage: '/goal',
      isGroup: true,
    });

    expect(goalRes.success).toBe(true);
    expect(goalRes.reply).toContain('Notre objectif');
    expect(goalRes.reply).not.toContain('coup de boost');

    const aideRes = await orchestrator.generateAndSendResponse({
      agentId: 'agent-1',
      conversationId: 'conv-1',
      contactPhoneNumber: '+237654016097',
      replyJid: '120363000000000001@g.us',
      incomingMessage:
        `[Message dans le groupe WhatsApp "Darling n I" de la part de Membre]\nsvp /aide\n` +
        `[Action demandée: /aide] : Présente brièvement les commandes (/boost, /goal, /services, /tarifs)${footer}`,
      isGroup: true,
    });

    expect(aideRes.success).toBe(true);
    expect(aideRes.reply).toContain('Commandes disponibles');
    expect(aideRes.reply).not.toContain('coup de boost');
  });

  it('answers allowed group greetings instead of returning [NO_REPLY] or /boost when [Action demandée: Salutation] is present', async () => {
    const orchestrator = new AIOrchestrator('http://wa-worker:4001');
    const wrappedGreeting =
      `[Message dans le groupe WhatsApp "Darling n I" de la part de Darling]\n` +
      `Bonjour\n` +
      `[Consignes spécifiques du groupe] : Répondre à tout les messages dès que nécessaire ainsi que les salutations\n` +
      `[Action demandée: Salutation] : Les consignes spécifiques du groupe demandent de répondre aux salutations.\n` +
      `(Consigne: Si le message est une commande (/boost, /goal, aide, services) réponds.)`;

    const res = await orchestrator.generateAndSendResponse({
      agentId: 'agent-1',
      conversationId: 'conv-1',
      contactPhoneNumber: '+237654016097',
      replyJid: '120363000000000001@g.us',
      incomingMessage: wrappedGreeting,
      rawIncomingMessage: 'Bonjour',
      isGroup: true,
    });

    expect(res.success).toBe(true);
    expect(res.abortedReason).toBeUndefined();
    expect(res.reply).toContain('Bonjour');
    expect(res.reply).not.toContain('coup de boost');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Also verify Rule 7 system prompt allows [Action demandée: Salutation]
    const systemPrompt = dispatchLLMCallMock.mock.calls[0][1].messages[0].content;
    expect(systemPrompt).toContain('[Action demandée: Salutation]');
  });
});
