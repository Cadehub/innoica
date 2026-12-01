import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { EventEmitter } from 'node:events';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';

const { makeWASocketMock, useMultiFileAuthStateMock, fetchLatestWaWebVersionMock, fetchLatestBaileysVersionMock, supabaseMock, mockSocketHolder } = vi.hoisted(() => {
  const holder: { lastConfig: any; lastSock: any } = { lastConfig: null, lastSock: null };
  return {
    mockSocketHolder: holder,
    makeWASocketMock: vi.fn(),
    useMultiFileAuthStateMock: vi.fn(),
    fetchLatestWaWebVersionMock: vi.fn(),
    fetchLatestBaileysVersionMock: vi.fn(),
    supabaseMock: {
      rpc: vi.fn(),
      from: vi.fn(),
    },
  };
});

function createMockSocket(config: any) {
  mockSocketHolder.lastConfig = config;
  const ev = new EventEmitter();
  const ws = new EventEmitter() as any;
  ws.isOpen = true;
  const sock = {
    ev,
    ws,
    user: { id: '237600000000:1@s.whatsapp.net', lid: '999888777@lid' },
    authState: { creds: { registered: true, me: { id: '237600000000@s.whatsapp.net' } } },
    sendMessageAck: vi.fn().mockResolvedValue(undefined),
    sendPresenceUpdate: vi.fn().mockResolvedValue(undefined),
    sendMessage: vi.fn().mockResolvedValue({ key: { id: 'OUT-1' } }),
    query: vi.fn().mockResolvedValue({ tag: 'iq', attrs: { type: 'result' } }),
    end: vi.fn(),
    requestPairingCode: vi.fn().mockResolvedValue('ABCD1234'),
  };
  mockSocketHolder.lastSock = sock;
  return sock;
}

vi.mock('@whiskeysockets/baileys', () => ({
  default: makeWASocketMock,
  useMultiFileAuthState: useMultiFileAuthStateMock,
  fetchLatestWaWebVersion: fetchLatestWaWebVersionMock,
  fetchLatestBaileysVersion: fetchLatestBaileysVersionMock,
  DisconnectReason: {
    loggedOut: 401,
    restartRequired: 515,
  },
  makeCacheableSignalKeyStore: (keys: any) => keys,
  downloadMediaMessage: vi.fn(),
  Browsers: { macOS: (name: string) => ['Mac OS', name, '14.4.1'] },
  proto: {},
}));

vi.mock('@innoica/database', () => ({
  createWorkerSupabaseClient: () => supabaseMock,
}));

import { WhatsAppSessionManager } from '../session-manager.js';
import { WhatsAppMessageHandler } from '../handlers/message-handler.js';

describe('WhatsAppSessionManager protocol reliability', () => {
  let tmpDir: string;

  beforeEach(async () => {
    vi.clearAllMocks();
    makeWASocketMock.mockImplementation((config: any) => createMockSocket(config));
    fetchLatestWaWebVersionMock.mockResolvedValue({ version: [2, 3000, 1056653580], isLatest: true });
    fetchLatestBaileysVersionMock.mockResolvedValue({ version: [2, 3000, 1043857760], isLatest: true });
    useMultiFileAuthStateMock.mockResolvedValue({
      state: {
        creds: { registered: true, me: { id: '237600000000@s.whatsapp.net' } },
        keys: { get: vi.fn(), set: vi.fn() },
      },
      saveCreds: vi.fn(),
    });
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'innoica-wa-test-'));
    supabaseMock.rpc.mockResolvedValue({ data: { ok: true }, error: null });
    supabaseMock.from.mockReturnValue({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({ data: null, error: null }),
    });
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  });

  it('acknowledges CB:status stanzas immediately via sendMessageAck and sets safe Baileys socket flags', async () => {
    const manager = new WhatsAppSessionManager(tmpDir);
    await manager.startSession('agent-1', '+237600000000', { isReconnect: true });

    const sock = mockSocketHolder.lastSock;
    const config = mockSocketHolder.lastConfig;

    expect(config.markOnlineOnConnect).toBe(false);
    expect(config.syncFullHistory).toBe(false);
    expect(config.version).toEqual([2, 3000, 1056653580]);
    expect(config.shouldIgnoreJid('12345@newsletter')).toBe(true);
    expect(config.shouldIgnoreJid('status@broadcast')).toBe(true);
    expect(config.shouldIgnoreJid('237654016097@s.whatsapp.net')).toBe(false);

    const statusNode = {
      tag: 'status',
      attrs: { id: 'STATUS-123', from: 'status@broadcast', participant: '237654016097@s.whatsapp.net', type: 'media' },
    };
    sock.ws.emit('CB:status', statusNode);

    await vi.waitFor(() => {
      expect(sock.sendMessageAck).toHaveBeenCalledTimes(1);
      expect(sock.sendMessageAck).toHaveBeenCalledWith(statusNode);
    });

    await manager.destroySession('agent-1');
  });

  it('does not poison processedIncomingMessageIds with a CIPHERTEXT stub so the decrypted retry is processed', async () => {
    const manager = new WhatsAppSessionManager(tmpDir);
    const received: any[] = [];
    manager.setIncomingMessageHandler(async (agentId, msg) => {
      received.push({ agentId, id: msg.key?.id, text: msg.message?.conversation });
    });

    await manager.startSession('agent-2', '+237600000000', { isReconnect: true });
    const sock = mockSocketHolder.lastSock;

    // 1. Undecrypted CIPHERTEXT stub (no msg.message)
    sock.ev.emit('messages.upsert', {
      type: 'notify',
      messages: [
        {
          key: { remoteJid: '237654016097@s.whatsapp.net', id: 'MSG-RETRY-1', fromMe: false },
          messageStubType: 2, // CIPHERTEXT
          message: undefined,
          messageTimestamp: Math.floor(Date.now() / 1000),
        },
      ],
    });

    // Wait a tick and ensure handler was NOT invoked for stub
    await new Promise((r) => setTimeout(r, 20));
    expect(received).toHaveLength(0);

    // 2. Decrypted message arrives on retry with the EXACT same msg.key.id
    sock.ev.emit('messages.upsert', {
      type: 'notify',
      messages: [
        {
          key: { remoteJid: '237654016097@s.whatsapp.net', id: 'MSG-RETRY-1', fromMe: false },
          message: { conversation: 'Bonjour, vous répondez ?' },
          messageTimestamp: Math.floor(Date.now() / 1000),
        },
      ],
    });

    await vi.waitFor(() => {
      expect(received).toHaveLength(1);
    });
    expect(received[0]).toEqual({
      agentId: 'agent-2',
      id: 'MSG-RETRY-1',
      text: 'Bonjour, vous répondez ?',
    });

    // 3. A true duplicate of the already-decrypted message IS ignored
    sock.ev.emit('messages.upsert', {
      type: 'notify',
      messages: [
        {
          key: { remoteJid: '237654016097@s.whatsapp.net', id: 'MSG-RETRY-1', fromMe: false },
          message: { conversation: 'Bonjour, vous répondez ?' },
          messageTimestamp: Math.floor(Date.now() / 1000),
        },
      ],
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(received).toHaveLength(1);

    await manager.destroySession('agent-2');
  });

  it('falls back to fetchLatestBaileysVersion when fetchLatestWaWebVersion returns isLatest: false without throwing', async () => {
    fetchLatestWaWebVersionMock.mockResolvedValueOnce({
      version: [2, 3000, 1043857760],
      isLatest: false,
      error: new Error('sw.js blocked'),
    });
    fetchLatestBaileysVersionMock.mockResolvedValueOnce({
      version: [2, 3000, 1057000001],
      isLatest: true,
    });

    const manager = new WhatsAppSessionManager(tmpDir);
    await manager.startSession('agent-fallback', '+237600000000', { isReconnect: true });

    expect(fetchLatestWaWebVersionMock).toHaveBeenCalledTimes(1);
    expect(fetchLatestBaileysVersionMock).toHaveBeenCalledTimes(1);
    expect(mockSocketHolder.lastConfig.version).toEqual([2, 3000, 1057000001]);

    await manager.destroySession('agent-fallback');
  });
});

describe('WhatsAppMessageHandler presence, group opt-in, greetings & slash commands', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ matched: false, success: true }),
    });
    supabaseMock.from.mockReturnValue({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      update: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({ data: null, error: null }),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends ZERO composing presence on paused or human_takeover or skipAi chats, and sends composing->paused on ai_active chats', async () => {
    const presenceSender = vi.fn().mockResolvedValue(undefined);
    const handler = new WhatsAppMessageHandler('http://ai-runtime:4002', { presenceSender });

    // Case 1: paused chat (+23794896031)
    supabaseMock.rpc.mockResolvedValueOnce({
      data: {
        ok: true,
        agentStatus: 'connected',
        conversationId: 'conv-paused',
        controlMode: 'paused',
        messageId: 'm-1',
        workspaceId: 'ws-1',
      },
      error: null,
    });

    await handler.handleIncomingMessage('agent-1', {
      key: { remoteJid: '23794896031@s.whatsapp.net', id: 'WA-PAUSED-1', fromMe: false },
      pushName: 'Paused Contact',
      message: { conversation: 'Salut' },
    });

    expect(presenceSender).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();

    // Case 2: active ai_active chat (654016097)
    supabaseMock.rpc.mockResolvedValueOnce({
      data: {
        ok: true,
        agentStatus: 'connected',
        conversationId: 'conv-active',
        controlMode: 'ai_active',
        messageId: 'm-2',
        workspaceId: 'ws-1',
      },
      error: null,
    });

    await handler.handleIncomingMessage('agent-1', {
      key: { remoteJid: '237654016097@s.whatsapp.net', id: 'WA-ACTIVE-1', fromMe: false },
      pushName: 'Active Contact',
      message: { conversation: 'Bonjour !' },
    });

    expect(presenceSender).toHaveBeenNthCalledWith(1, 'agent-1', '237654016097@s.whatsapp.net', 'composing');
    expect(presenceSender).toHaveBeenNthCalledWith(2, 'agent-1', '237654016097@s.whatsapp.net', 'paused');
    expect(fetchMock).toHaveBeenCalledWith(
      'http://ai-runtime:4002/api/generate-response',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('sends ZERO composing presence on paused image, document, and audio chats', async () => {
    const presenceSender = vi.fn().mockResolvedValue(undefined);
    const mediaDownloader = vi.fn().mockResolvedValue(Buffer.from([0xff, 0xd8, 0xff]));
    const handler = new WhatsAppMessageHandler('http://ai-runtime:4002', {
      presenceSender,
      mediaDownloader,
    });

    // Image on paused chat
    supabaseMock.rpc.mockResolvedValueOnce({
      data: { ok: true, agentStatus: 'connected', conversationId: 'c1', controlMode: 'paused', messageId: 'm1', workspaceId: 'ws-1' },
      error: null,
    });
    await handler.handleIncomingMessage('agent-1', {
      key: { remoteJid: '23794896031@s.whatsapp.net', id: 'IMG-1', fromMe: false },
      message: { imageMessage: { mimetype: 'image/jpeg', caption: 'Photo' } },
    });

    // Document on paused chat
    supabaseMock.rpc.mockResolvedValueOnce({
      data: { ok: true, agentStatus: 'connected', conversationId: 'c1', controlMode: 'paused', messageId: 'm2', workspaceId: 'ws-1' },
      error: null,
    });
    await handler.handleIncomingMessage('agent-1', {
      key: { remoteJid: '23794896031@s.whatsapp.net', id: 'DOC-1', fromMe: false },
      message: { documentMessage: { fileName: 'test.pdf', mimetype: 'application/pdf', fileLength: 100 } },
    });

    // Audio on paused chat
    supabaseMock.rpc.mockResolvedValueOnce({
      data: {
        ok: true,
        workspaceId: 'ws-1',
        agentStatus: 'connected',
        hasVoiceUnderstanding: true,
        conversationId: 'c1',
        controlMode: 'paused',
        messageId: 'm3',
      },
      error: null,
    });
    await handler.handleIncomingMessage('agent-1', {
      key: { remoteJid: '23794896031@s.whatsapp.net', id: 'AUD-1', fromMe: false },
      message: { audioMessage: { mimetype: 'audio/ogg; codecs=opus', seconds: 4, ptt: true } },
    });

    expect(presenceSender).not.toHaveBeenCalled();
    expect(mediaDownloader).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('enforces strict opt-in group gating: ignores unconfigured (null) and inactive (is_active: false) groups completely', async () => {
    const groupMetadataFetcher = vi.fn().mockResolvedValue({ subject: 'Personal Family Group' });
    const handler = new WhatsAppMessageHandler('http://ai-runtime:4002', { groupMetadataFetcher });

    // 1. Unconfigured group -> worker_get_group_config returns null
    supabaseMock.rpc.mockResolvedValueOnce({ data: null, error: null });
    await handler.handleIncomingMessage('agent-1', {
      key: { remoteJid: '120363000000000001@g.us', participant: '237654016097@s.whatsapp.net', id: 'GRP-NULL-1', fromMe: false },
      message: { conversation: '/boost' },
    });

    // 2. Explicitly disabled group -> worker_get_group_config returns is_active: false
    supabaseMock.rpc.mockResolvedValueOnce({
      data: { group_jid: '120363000000000002@g.us', group_name: 'Disabled Group', is_active: false, monitor_mode: 'smart_needed' },
      error: null,
    });
    await handler.handleIncomingMessage('agent-1', {
      key: { remoteJid: '120363000000000002@g.us', participant: '237654016097@s.whatsapp.net', id: 'GRP-OFF-1', fromMe: false },
      message: { conversation: 'Comment ça marche ?' },
    });

    expect(groupMetadataFetcher).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    // Only the two worker_get_group_config calls, no worker_ingest_inbound_message
    expect(supabaseMock.rpc).toHaveBeenCalledTimes(2);
  });

  it('allows greetings in smart_needed mode when custom_instructions mentions salutations and blocks them otherwise', async () => {
    const handler = new WhatsAppMessageHandler('http://ai-runtime:4002');
    const agentsTableSpy = vi.fn();
    supabaseMock.from.mockImplementation((table: string) => {
      if (table === 'agents') agentsTableSpy();
      return {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        single: vi.fn().mockResolvedValue({ data: null, error: null }),
      };
    });

    // 1. Group WITHOUT greeting instructions -> "Bonjour" is ignored
    supabaseMock.rpc.mockResolvedValueOnce({
      data: {
        group_jid: '120363111111111111@g.us',
        group_name: 'Quiet Group',
        is_active: true,
        monitor_mode: 'smart_needed',
        custom_instructions: 'Répondre uniquement aux questions techniques.',
      },
      error: null,
    });

    await handler.handleIncomingMessage('agent-1', {
      key: { remoteJid: '120363111111111111@g.us', participant: '237654016097@s.whatsapp.net', id: 'GRP-G1', fromMe: false },
      message: { conversation: 'Bonjour tout le monde' },
    });
    expect(fetchMock).not.toHaveBeenCalled();

    // 2. Group WITH salutations instruction ("Darling n I") -> "Bonjour" IS dispatched, and uses ingestRes.workspaceId directly without querying agents
    supabaseMock.rpc
      .mockResolvedValueOnce({
        data: {
          group_jid: '120363222222222222@g.us',
          group_name: 'Darling n I',
          is_active: true,
          monitor_mode: 'smart_needed',
          custom_instructions: 'Répondre à tout les messages dès que nécessaire ainsi que les salutations ',
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          ok: true,
          conversationId: 'conv-grp-1',
          controlMode: 'ai_active',
          workspaceId: 'ws-from-ingest',
        },
        error: null,
      });

    await handler.handleIncomingMessage('agent-1', {
      key: { remoteJid: '120363222222222222@g.us', participant: '237654016097@s.whatsapp.net', id: 'GRP-G2', fromMe: false },
      pushName: 'Client',
      message: { conversation: 'Hi' },
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      'http://ai-runtime:4002/api/generate-response',
      expect.objectContaining({ method: 'POST' })
    );
    expect(agentsTableSpy).not.toHaveBeenCalled();
  });

  it('recognizes mid-sentence /boost slash command with (?:^|\\s)\\/ even in mentions_only mode', async () => {
    const handler = new WhatsAppMessageHandler('http://ai-runtime:4002');

    supabaseMock.rpc
      .mockResolvedValueOnce({
        data: {
          group_jid: '120363333333333333@g.us',
          group_name: 'Promo Group',
          is_active: true,
          monitor_mode: 'mentions_only',
          keywords: [],
          custom_instructions: '',
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          ok: true,
          conversationId: 'conv-grp-2',
          controlMode: 'ai_active',
          workspaceId: 'ws-from-ingest',
        },
        error: null,
      });

    await handler.handleIncomingMessage('agent-1', {
      key: { remoteJid: '120363333333333333@g.us', participant: '237654016097@s.whatsapp.net', id: 'GRP-CMD-1', fromMe: true },
      pushName: 'Owner',
      message: { conversation: 'svp /boost maintenant' },
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0];
    const body = JSON.parse(init.body);
    expect(body.incomingMessage).toContain('[Action demandée: /boost]');
    expect(body.rawIncomingMessage).toBe('svp /boost maintenant');
  });

  it('recognizes mid-sentence /aide in mentions_only mode, rejects URL /aide, and emits [Action demandée: Salutation] for emoji greetings', async () => {
    const handler = new WhatsAppMessageHandler('http://ai-runtime:4002');

    // 1. Mid-sentence /aide -> accepted
    supabaseMock.rpc
      .mockResolvedValueOnce({
        data: {
          group_jid: '120363444444444444@g.us',
          group_name: 'Support Group',
          is_active: true,
          monitor_mode: 'mentions_only',
          keywords: [],
          custom_instructions: '',
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          ok: true,
          agentStatus: 'connected',
          conversationId: 'conv-grp-3',
          controlMode: 'ai_active',
          workspaceId: 'ws-from-ingest',
        },
        error: null,
      });

    await handler.handleIncomingMessage('agent-1', {
      key: { remoteJid: '120363444444444444@g.us', participant: '237654016097@s.whatsapp.net', id: 'GRP-AIDE-1', fromMe: false },
      pushName: 'Member',
      message: { conversation: 'svp /aide merci' },
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const bodyAide = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(bodyAide.incomingMessage).toContain('[Action demandée: /aide]');
    expect(bodyAide.rawIncomingMessage).toBe('svp /aide merci');

    // 2. URL containing /aide -> NOT treated as slash command in mentions_only mode
    supabaseMock.rpc.mockResolvedValueOnce({
      data: {
        group_jid: '120363444444444444@g.us',
        group_name: 'Support Group',
        is_active: true,
        monitor_mode: 'mentions_only',
        keywords: [],
        custom_instructions: '',
      },
      error: null,
    });

    await handler.handleIncomingMessage('agent-1', {
      key: { remoteJid: '120363444444444444@g.us', participant: '237654016097@s.whatsapp.net', id: 'GRP-URL-1', fromMe: false },
      pushName: 'Member',
      message: { conversation: 'Regarde https://example.com/aide' },
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);

    // 3. Emoji greeting in Darling n I -> emits [Action demandée: Salutation]
    supabaseMock.rpc
      .mockResolvedValueOnce({
        data: {
          group_jid: '120363555555555555@g.us',
          group_name: 'Darling n I',
          is_active: true,
          monitor_mode: 'smart_needed',
          custom_instructions: 'Répondre à tout les messages dès que nécessaire ainsi que les salutations ',
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          ok: true,
          agentStatus: 'connected',
          conversationId: 'conv-grp-4',
          controlMode: 'ai_active',
          workspaceId: 'ws-from-ingest',
        },
        error: null,
      });

    await handler.handleIncomingMessage('agent-1', {
      key: { remoteJid: '120363555555555555@g.us', participant: '237654016097@s.whatsapp.net', id: 'GRP-GREET-1', fromMe: false },
      pushName: 'Darling',
      message: { conversation: 'Bonjour 👋' },
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const bodyGreet = JSON.parse(fetchMock.mock.calls[1][1].body);
    expect(bodyGreet.incomingMessage).toContain('[Action demandée: Salutation]');
    expect(bodyGreet.rawIncomingMessage).toBe('Bonjour 👋');
  });
});
