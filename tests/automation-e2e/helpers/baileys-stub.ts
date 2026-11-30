import crypto from 'node:crypto';
import type { proto } from '@whiskeysockets/baileys';

export type BaileysFaultMode =
  | 'http_500'
  | 'http_503'
  | 'network_error'
  | 'timeout'
  | 'empty_message_id';

export interface BaileysFaultRule {
  mode: BaileysFaultMode;
  agentId?: string;
  toPhone?: string;
  endpoint?: 'send' | 'send-media';
  remaining?: number; // default: 1; Infinity for persistent
  delayMs?: number;
  errorMessage?: string;
}

export interface OutboundSendAttempt {
  attemptIndex: number;
  timestamp: string;
  agentId: string;
  endpoint: 'send' | 'send-media';
  toPhone: string;
  text?: string;
  mediaUrl?: string;
  mediaType?: 'image' | 'document' | 'audio';
  fileName?: string;
  caption?: string;
  headers: Record<string, string>;
  workerSecretPresent: boolean;
  workerSecret?: string;
  status:
    | 'confirmed'
    | 'rejected_400'
    | 'rejected_401'
    | 'failed_http'
    | 'failed_network'
    | 'timed_out'
    | 'empty_message_id';
  httpStatus?: number;
  messageId?: string;
  error?: string;
}

export interface ConfirmedOutboundSend {
  messageId: string;
  agentId: string;
  endpoint: 'send' | 'send-media';
  toPhone: string;
  text?: string;
  mediaUrl?: string;
  mediaType?: 'image' | 'document' | 'audio';
  fileName?: string;
  caption?: string;
  timestamp: string;
}

export interface BaileysStubOptions {
  baseUrl?: string;
  expectedWorkerSecret?: string;
}

export interface IncomingTextMessageOptions {
  remoteJid: string;
  remoteJidAlt?: string;
  id?: string;
  fromMe?: boolean;
  participant?: string;
  pushName?: string;
  text: string;
  quotedStanzaId?: string;
  quotedParticipant?: string;
  quotedText?: string;
  messageTimestamp?: number;
  ephemeral?: boolean;
}

export interface IncomingMediaMessageOptions {
  kind: 'image' | 'audio' | 'document';
  remoteJid: string;
  remoteJidAlt?: string;
  id?: string;
  fromMe?: boolean;
  participant?: string;
  pushName?: string;
  caption?: string;
  mimeType?: string;
  fileLength?: number;
  seconds?: number;
  ptt?: boolean;
  fileName?: string;
  height?: number;
  width?: number;
  messageTimestamp?: number;
}

function normalizePhoneOrJid(val: string): string {
  if (!val) return '';
  if (val.includes('@')) return val.toLowerCase();
  return val.replace(/\D/g, '');
}

function extractStandardPhoneDigits(val: string): string | null {
  if (!val) return null;
  const lower = val.toLowerCase().trim();
  if (!lower.includes('@')) {
    const digits = lower.replace(/\D/g, '');
    return digits || null;
  }
  if (lower.endsWith('@s.whatsapp.net')) {
    const userPart = lower.slice(0, lower.indexOf('@')).replace(/:\d+$/, '');
    const digits = userPart.replace(/\D/g, '');
    return digits || null;
  }
  return null;
}

function generateBaileysMessageId(): string {
  return `3EB0${crypto.randomBytes(9).toString('hex').toUpperCase()}`;
}

export class BaileysStub {
  private baseUrl: string;
  private expectedWorkerSecret?: string;
  private faults: BaileysFaultRule[] = [];
  private attempts: OutboundSendAttempt[] = [];
  private confirmedSends: ConfirmedOutboundSend[] = [];
  private presenceUpdates: Array<{ agentId: string; toJid: string; presence: string; timestamp: string }> = [];

  constructor(options?: BaileysStubOptions) {
    this.baseUrl = (options?.baseUrl || 'http://localhost:4001').replace(/\/+$/, '');
    this.expectedWorkerSecret = options?.expectedWorkerSecret;
  }

  public setBaseUrl(baseUrl: string): void {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  public injectFault(rule: BaileysFaultRule): void {
    this.faults.push({ ...rule, remaining: rule.remaining ?? 1 });
  }

  public failNext(
    count: number,
    mode: BaileysFaultMode = 'http_500',
    opts?: Omit<BaileysFaultRule, 'mode' | 'remaining'>
  ): void {
    this.injectFault({
      mode,
      remaining: count,
      ...opts,
    });
  }

  public clearFaults(): void {
    this.faults = [];
  }

  public clearHistory(): void {
    this.attempts = [];
    this.confirmedSends = [];
    this.presenceUpdates = [];
  }

  public reset(): void {
    this.clearFaults();
    this.clearHistory();
  }

  public getAttempts(): OutboundSendAttempt[] {
    return [...this.attempts];
  }

  public getConfirmedSends(): ConfirmedOutboundSend[] {
    return [...this.confirmedSends];
  }

  public getConfirmedTo(phoneOrJid: string): ConfirmedOutboundSend[] {
    const targetNorm = normalizePhoneOrJid(phoneOrJid);
    const targetDigits = extractStandardPhoneDigits(phoneOrJid);
    return this.confirmedSends.filter((s) => {
      if (s.toPhone === phoneOrJid) return true;
      if (normalizePhoneOrJid(s.toPhone) === targetNorm) return true;
      if (targetDigits) {
        const candidateDigits = extractStandardPhoneDigits(s.toPhone);
        if (candidateDigits && candidateDigits === targetDigits) return true;
      }
      return false;
    });
  }

  public getPresenceUpdates() {
    return [...this.presenceUpdates];
  }

  private consumeMatchingFault(
    agentId: string,
    toPhone: string,
    endpoint: 'send' | 'send-media'
  ): BaileysFaultRule | null {
    for (let i = 0; i < this.faults.length; i++) {
      const rule = this.faults[i];
      if (rule.agentId && rule.agentId !== agentId) continue;
      if (rule.toPhone && rule.toPhone !== toPhone) continue;
      if (rule.endpoint && rule.endpoint !== endpoint) continue;
      const rem = rule.remaining ?? 1;
      if (rem <= 0) continue;
      if (Number.isFinite(rem)) {
        rule.remaining = rem - 1;
        if (rule.remaining <= 0) {
          this.faults.splice(i, 1);
        }
      }
      return rule;
    }
    return null;
  }

  private async waitWithAbort(delayMs: number, signal?: AbortSignal | null): Promise<void> {
    if (signal?.aborted) {
      throw signal.reason ?? new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    }
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        signal?.removeEventListener('abort', onAbort);
        resolve();
      }, delayMs);
      const onAbort = () => {
        clearTimeout(timer);
        reject(signal?.reason ?? new DOMException('The operation was aborted due to timeout', 'TimeoutError'));
      };
      signal?.addEventListener('abort', onAbort, { once: true });
    });
  }

  private async processOutboundSend(params: {
    agentId: string;
    endpoint: 'send' | 'send-media';
    body: Record<string, any>;
    headersRecord: Record<string, string>;
    signal?: AbortSignal | null;
  }): Promise<{ httpStatus: number; payload: Record<string, any> }> {
    const { agentId, endpoint, body, headersRecord, signal } = params;
    const toPhone = String(body.toPhone || '');
    const text = body.text !== undefined ? String(body.text) : undefined;
    const mediaUrl = body.mediaUrl !== undefined ? String(body.mediaUrl) : undefined;
    const mediaType = body.mediaType as 'image' | 'document' | 'audio' | undefined;
    const fileName = body.fileName !== undefined ? String(body.fileName) : undefined;
    const caption = body.caption !== undefined ? String(body.caption) : undefined;
    const workerSecret = headersRecord['x-worker-secret'];
    const workerSecretPresent = typeof workerSecret === 'string' && workerSecret.length > 0;

    const baseAttempt: Omit<OutboundSendAttempt, 'status'> = {
      attemptIndex: this.attempts.length + 1,
      timestamp: new Date().toISOString(),
      agentId,
      endpoint,
      toPhone,
      text,
      mediaUrl,
      mediaType,
      fileName,
      caption,
      headers: headersRecord,
      workerSecretPresent,
      workerSecret,
    };

    if (this.expectedWorkerSecret && workerSecret !== this.expectedWorkerSecret) {
      this.attempts.push({
        ...baseAttempt,
        status: 'rejected_401',
        httpStatus: 401,
        error: 'Unauthorized worker secret',
      });
      return { httpStatus: 401, payload: { success: false, error: 'Unauthorized' } };
    }

    if (endpoint === 'send' && (!toPhone || (!text && !mediaUrl))) {
      this.attempts.push({
        ...baseAttempt,
        status: 'rejected_400',
        httpStatus: 400,
        error: 'toPhone et text (ou mediaUrl) sont requis',
      });
      return { httpStatus: 400, payload: { error: 'toPhone et text (ou mediaUrl) sont requis' } };
    }

    if (endpoint === 'send-media' && (!toPhone || !mediaUrl)) {
      this.attempts.push({
        ...baseAttempt,
        status: 'rejected_400',
        httpStatus: 400,
        error: 'toPhone et mediaUrl sont requis',
      });
      return { httpStatus: 400, payload: { error: 'toPhone et mediaUrl sont requis' } };
    }

    const fault = this.consumeMatchingFault(agentId, toPhone, endpoint);
    if (fault) {
      if (fault.mode === 'http_500' || fault.mode === 'http_503') {
        const status = fault.mode === 'http_503' ? 503 : 500;
        const error = fault.errorMessage || `Simulated Baileys HTTP ${status} failure`;
        this.attempts.push({
          ...baseAttempt,
          status: 'failed_http',
          httpStatus: status,
          error,
        });
        return { httpStatus: status, payload: { success: false, error } };
      }

      if (fault.mode === 'network_error') {
        const error = fault.errorMessage || 'ECONNREFUSED simulated Baileys network error';
        this.attempts.push({
          ...baseAttempt,
          status: 'failed_network',
          error,
        });
        throw new TypeError(error);
      }

      if (fault.mode === 'timeout') {
        const delayMs = fault.delayMs ?? 5000;
        try {
          await this.waitWithAbort(delayMs, signal);
          const error = fault.errorMessage || 'Simulated Baileys gateway timeout';
          this.attempts.push({
            ...baseAttempt,
            status: 'timed_out',
            httpStatus: 504,
            error,
          });
          return { httpStatus: 504, payload: { success: false, error } };
        } catch (abortErr: any) {
          this.attempts.push({
            ...baseAttempt,
            status: 'timed_out',
            error: abortErr?.message || 'Timeout aborted',
          });
          throw abortErr;
        }
      }

      if (fault.mode === 'empty_message_id') {
        this.attempts.push({
          ...baseAttempt,
          status: 'empty_message_id',
          httpStatus: 200,
          messageId: '',
        });
        return { httpStatus: 200, payload: { success: true, messageId: '' } };
      }
    }

    const messageId = generateBaileysMessageId();
    this.attempts.push({
      ...baseAttempt,
      status: 'confirmed',
      httpStatus: 200,
      messageId,
    });
    this.confirmedSends.push({
      messageId,
      agentId,
      endpoint,
      toPhone,
      text,
      mediaUrl,
      mediaType,
      fileName,
      caption,
      timestamp: baseAttempt.timestamp,
    });
    return { httpStatus: 200, payload: { success: true, messageId } };
  }

  public handleFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> | null {
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    let parsedUrl: URL;
    let baseParsed: URL;
    try {
      parsedUrl = new URL(urlStr);
      baseParsed = new URL(this.baseUrl);
    } catch {
      return null;
    }

    const basePath = baseParsed.pathname.replace(/\/+$/, '');
    const matchesBasePath =
      basePath === '' ||
      parsedUrl.pathname === basePath ||
      parsedUrl.pathname.startsWith(`${basePath}/`);
    if (parsedUrl.origin !== baseParsed.origin || !matchesBasePath) {
      return null;
    }

    return this.dispatchMatchedUrl(urlStr, init);
  }

  public async handleHttpRequest(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const matched = this.handleFetch(input, init);
    if (!matched) {
      throw new Error(`BaileysStub received unmatched URL: ${String(input)}`);
    }
    return matched;
  }

  private async dispatchMatchedUrl(urlStr: string, init?: RequestInit): Promise<Response> {
    const url = new URL(urlStr);
    const method = (init?.method || 'GET').toUpperCase();
    const headersObj = new Headers(init?.headers);
    const headersRecord: Record<string, string> = {};
    headersObj.forEach((v, k) => {
      headersRecord[k.toLowerCase()] = v;
    });

    const parseJsonBody = (): Record<string, any> => {
      if (!init?.body) return {};
      return JSON.parse(String(init.body));
    };

    const sendMatch = /^\/api\/sessions\/([^/]+)\/send$/.exec(url.pathname);
    if (sendMatch && method === 'POST') {
      const agentId = decodeURIComponent(sendMatch[1]);
      const result = await this.processOutboundSend({
        agentId,
        endpoint: 'send',
        body: parseJsonBody(),
        headersRecord,
        signal: init?.signal,
      });
      return new Response(JSON.stringify(result.payload), {
        status: result.httpStatus,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const sendMediaMatch = /^\/api\/sessions\/([^/]+)\/send-media$/.exec(url.pathname);
    if (sendMediaMatch && method === 'POST') {
      const agentId = decodeURIComponent(sendMediaMatch[1]);
      const result = await this.processOutboundSend({
        agentId,
        endpoint: 'send-media',
        body: parseJsonBody(),
        headersRecord,
        signal: init?.signal,
      });
      return new Response(JSON.stringify(result.payload), {
        status: result.httpStatus,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const presenceMatch = /^\/api\/sessions\/([^/]+)\/presence$/.exec(url.pathname);
    if (presenceMatch && method === 'POST') {
      const agentId = decodeURIComponent(presenceMatch[1]);
      const body = parseJsonBody();
      this.presenceUpdates.push({
        agentId,
        toJid: String(body.toPhone || body.toJid || ''),
        presence: String(body.presence || 'composing'),
        timestamp: new Date().toISOString(),
      });
      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const statusMatch = /^\/api\/sessions\/([^/]+)\/status$/.exec(url.pathname);
    if (statusMatch && method === 'GET') {
      const agentId = decodeURIComponent(statusMatch[1]);
      return new Response(JSON.stringify({ agentId, status: 'connected' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ error: `Unknown whatsapp-worker route: ${method} ${url.pathname}` }), {
      status: 404,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  public createSessionManagerMock() {
    const stub = this;
    return {
      sendMessage: async (agentId: string, toPhone: string, text: string) => {
        const res = await stub.processOutboundSend({
          agentId,
          endpoint: 'send',
          body: { toPhone, text },
          headersRecord: stub.expectedWorkerSecret ? { 'x-worker-secret': stub.expectedWorkerSecret } : {},
        });
        if (res.httpStatus >= 400) {
          throw new Error(res.payload.error || `HTTP ${res.httpStatus}`);
        }
        return { messageId: res.payload.messageId };
      },
      sendMediaMessage: async (
        agentId: string,
        toPhone: string,
        media: { type: 'image' | 'document' | 'audio'; url: string; fileName?: string; caption?: string }
      ) => {
        const res = await stub.processOutboundSend({
          agentId,
          endpoint: 'send-media',
          body: {
            toPhone,
            mediaUrl: media.url,
            mediaType: media.type,
            fileName: media.fileName,
            caption: media.caption,
          },
          headersRecord: stub.expectedWorkerSecret ? { 'x-worker-secret': stub.expectedWorkerSecret } : {},
        });
        if (res.httpStatus >= 400) {
          throw new Error(res.payload.error || `HTTP ${res.httpStatus}`);
        }
        return { messageId: res.payload.messageId };
      },
      sendPresence: async (
        agentId: string,
        toJid: string,
        presence: 'composing' | 'paused' | 'recording' | 'available'
      ) => {
        stub.presenceUpdates.push({
          agentId,
          toJid,
          presence,
          timestamp: new Date().toISOString(),
        });
      },
      getSessionStatus: (agentId: string) => ({ agentId, status: 'connected' }),
      verifySessionHealth: async (agentId: string) => ({
        agentId,
        healthy: true,
        status: 'connected',
        latencyMs: 1,
      }),
      startSession: async () => ({ status: 'pairing', pairingCode: '12345678' }),
      destroySession: async () => undefined,
      fetchParticipatingGroups: async (_agentId: string) => [],
      getGroupMetadata: async (_agentId: string, groupJid: string) => ({
        id: groupJid,
        subject: 'Stub Group',
        participants: [],
      }),
      manageGroupParticipants: async (
        _agentId: string,
        groupJid: string,
        participants: string[],
        action: 'add' | 'remove' | 'promote' | 'demote'
      ) => ({ groupJid, participants, action, status: 'ok' }),
      updateGroupSettings: async (
        _agentId: string,
        groupJid: string,
        setting: 'announcement' | 'not_announcement' | 'locked' | 'unlocked'
      ) => ({ groupJid, setting, status: 'ok' }),
      getChannelMetadata: async (_agentId: string, channelJid: string) => ({
        id: channelJid,
        name: 'Stub Channel',
        subscribers: 0,
      }),
    };
  }

  public buildIncomingTextMessage(opts: IncomingTextMessageOptions): proto.IWebMessageInfo {
    const id = opts.id || `WA-IN-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
    const innerMessage: proto.IMessage = opts.quotedStanzaId
      ? {
          extendedTextMessage: {
            text: opts.text,
            contextInfo: {
              stanzaId: opts.quotedStanzaId,
              ...(opts.quotedParticipant ? { participant: opts.quotedParticipant } : {}),
              ...(opts.quotedText ? { quotedMessage: { conversation: opts.quotedText } } : {}),
            },
          },
        }
      : { conversation: opts.text };

    const message: proto.IMessage = opts.ephemeral
      ? { ephemeralMessage: { message: innerMessage } }
      : innerMessage;

    const key: Record<string, any> = {
      remoteJid: opts.remoteJid,
      id,
      fromMe: opts.fromMe ?? false,
    };
    if (opts.remoteJidAlt) key.remoteJidAlt = opts.remoteJidAlt;
    if (opts.participant) key.participant = opts.participant;

    return {
      key,
      pushName: opts.pushName ?? 'Contact',
      messageTimestamp: opts.messageTimestamp ?? Math.floor(Date.now() / 1000),
      message,
    } as proto.IWebMessageInfo;
  }

  public buildIncomingMediaMessage(opts: IncomingMediaMessageOptions): proto.IWebMessageInfo {
    const id = opts.id || `WA-IN-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
    let message: proto.IMessage;

    if (opts.kind === 'image') {
      message = {
        imageMessage: {
          mimetype: opts.mimeType || 'image/jpeg',
          caption: opts.caption,
          fileLength: opts.fileLength ?? 1024,
          height: opts.height ?? 480,
          width: opts.width ?? 640,
          url: 'https://mmg.whatsapp.net/simulated/image',
          directPath: '/simulated/image',
          mediaKey: new Uint8Array(32),
        },
      };
    } else if (opts.kind === 'audio') {
      message = {
        audioMessage: {
          mimetype: opts.mimeType || 'audio/ogg; codecs=opus',
          seconds: opts.seconds ?? 4,
          fileLength: opts.fileLength ?? 4096,
          ptt: opts.ptt ?? true,
        },
      };
    } else {
      message = {
        documentMessage: {
          mimetype: opts.mimeType || 'application/pdf',
          fileName: opts.fileName || 'document.pdf',
          caption: opts.caption,
          fileLength: opts.fileLength ?? 8192,
        },
      };
    }

    const key: Record<string, any> = {
      remoteJid: opts.remoteJid,
      id,
      fromMe: opts.fromMe ?? false,
    };
    if (opts.remoteJidAlt) key.remoteJidAlt = opts.remoteJidAlt;
    if (opts.participant) key.participant = opts.participant;

    return {
      key,
      pushName: opts.pushName ?? 'Contact',
      messageTimestamp: opts.messageTimestamp ?? Math.floor(Date.now() / 1000),
      message,
    } as proto.IWebMessageInfo;
  }
}
