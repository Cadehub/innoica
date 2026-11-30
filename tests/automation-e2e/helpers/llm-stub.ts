import crypto from 'node:crypto';
import type { AIProvider } from '@innoica/shared';
import { encryptSecret } from '@innoica/shared/server';

export const TEST_ENCRYPTION_MASTER_KEY =
  '4f9c2d1b8e7a3f0c6d5e4b3a2f1e0d9c8b7a6f5e4d3c2b1a0f9e8d7c6b5a4f3e';

export interface NormalizedLlmMessage {
  role: 'system' | 'user' | 'assistant';
  content: unknown;
}

export interface ParsedLlmRequest {
  provider: AIProvider;
  endpointType: 'chat' | 'models';
  url: string;
  model: string;
  apiKey: string;
  messages: NormalizedLlmMessage[];
  responseFormat?: unknown;
  rawBody: Record<string, any>;
  headers: Record<string, string>;
  timestamp: string;
}

export type LlmStubResult =
  | { type: 'json'; data: unknown; status?: number }
  | { type: 'text'; text: string; status?: number }
  | { type: 'malformed_json'; rawText?: string }
  | { type: 'http_error'; status: 400 | 401 | 402 | 403 | 404 | 429 | 500 | 503; body?: string }
  | { type: 'network_error'; message?: string }
  | { type: 'timeout'; delayMs?: number };

export interface LlmStubRule {
  id?: string;
  match?: (req: ParsedLlmRequest) => boolean;
  remaining?: number; // default: 1; Infinity for persistent
  respond: LlmStubResult | ((req: ParsedLlmRequest) => LlmStubResult | Promise<LlmStubResult>);
}

export interface LlmStubOptions {
  validApiKeys?: Partial<Record<AIProvider, string[]>>;
  defaultResponder?: (req: ParsedLlmRequest) => LlmStubResult | Promise<LlmStubResult>;
}

export interface EncryptedByokCredentialFixture {
  id: string;
  provider: AIProvider;
  plainApiKey: string;
  encrypted_api_key: string;
  key_hint: string;
}

export function ensureTestEncryptionKey(customKey = TEST_ENCRYPTION_MASTER_KEY): string {
  if (!process.env.ENCRYPTION_MASTER_KEY) {
    process.env.ENCRYPTION_MASTER_KEY = customKey;
  }
  return process.env.ENCRYPTION_MASTER_KEY;
}

export function createEncryptedByokCredential(
  provider: AIProvider,
  plainApiKey?: string,
  masterKeyHex?: string
): EncryptedByokCredentialFixture {
  const keyHex = masterKeyHex || ensureTestEncryptionKey();
  const keyBuf = Buffer.from(keyHex, 'hex');
  const rawKey =
    plainApiKey ||
    (provider === 'groq'
      ? `gsk_test_${crypto.randomBytes(12).toString('hex')}`
      : provider === 'gemini'
        ? `AIzaTest_${crypto.randomBytes(12).toString('hex')}`
        : `sk-test-${crypto.randomBytes(12).toString('hex')}`);

  const encrypted_api_key = encryptSecret(rawKey, keyBuf);
  const key_hint = rawKey.length >= 8 ? `${rawKey.slice(0, 3)}...${rawKey.slice(-4)}` : '••••';
  return {
    id: crypto.randomUUID(),
    provider,
    plainApiKey: rawKey,
    encrypted_api_key,
    key_hint,
  };
}

function detectProviderEndpoint(url: URL): {
  provider: AIProvider;
  endpointType: 'chat' | 'models';
  geminiModel?: string;
} | null {
  const host = url.hostname.toLowerCase();
  const pathname = url.pathname;

  if (host === 'api.groq.com') {
    if (pathname === '/openai/v1/chat/completions') return { provider: 'groq', endpointType: 'chat' };
    if (pathname === '/openai/v1/models') return { provider: 'groq', endpointType: 'models' };
  }
  if (host === 'openrouter.ai') {
    if (pathname === '/api/v1/chat/completions') return { provider: 'openrouter', endpointType: 'chat' };
    if (pathname === '/api/v1/models') return { provider: 'openrouter', endpointType: 'models' };
  }
  if (host === 'api.openai.com') {
    if (pathname === '/v1/chat/completions') return { provider: 'openai', endpointType: 'chat' };
    if (pathname === '/v1/models') return { provider: 'openai', endpointType: 'models' };
  }
  if (host === 'generativelanguage.googleapis.com') {
    const genMatch = /^\/v1beta\/models\/([^/:]+):generateContent$/.exec(pathname);
    if (genMatch) {
      return { provider: 'gemini', endpointType: 'chat', geminiModel: decodeURIComponent(genMatch[1]) };
    }
    if (pathname === '/v1beta/models') {
      return { provider: 'gemini', endpointType: 'models' };
    }
  }
  return null;
}

export class LlmStub {
  private rules: LlmStubRule[] = [];
  private defaultResponder?: (req: ParsedLlmRequest) => LlmStubResult | Promise<LlmStubResult>;
  private calls: ParsedLlmRequest[] = [];
  private validApiKeys?: Partial<Record<AIProvider, string[]>>;

  constructor(options?: LlmStubOptions) {
    this.validApiKeys = options?.validApiKeys;
    this.defaultResponder = options?.defaultResponder;
  }

  public addRule(rule: LlmStubRule): void {
    this.rules.push({ ...rule, remaining: rule.remaining ?? 1 });
  }

  public enqueueJson(
    data: unknown,
    match?: (req: ParsedLlmRequest) => boolean,
    remaining = 1
  ): void {
    this.addRule({
      match,
      remaining,
      respond: { type: 'json', data },
    });
  }

  public enqueueText(
    text: string,
    match?: (req: ParsedLlmRequest) => boolean,
    remaining = 1
  ): void {
    this.addRule({
      match,
      remaining,
      respond: { type: 'text', text },
    });
  }

  public enqueueMalformedJson(
    rawText = '{ "broken": true, "unterminated": ',
    match?: (req: ParsedLlmRequest) => boolean,
    remaining = 1
  ): void {
    this.addRule({
      match,
      remaining,
      respond: { type: 'malformed_json', rawText },
    });
  }

  public enqueueAmbiguousClarification(
    candidates: Array<{ executionId?: string; waitContextId?: string; reason: string; confidence?: number }>,
    question: string,
    match?: (req: ParsedLlmRequest) => boolean
  ): void {
    this.enqueueJson(
      {
        ambiguous: true,
        decision: 'clarify',
        action: 'request_clarification',
        clarificationQuestion: question,
        candidates,
      },
      match
    );
  }

  public enqueueFault(
    mode: '401' | '429' | '503' | 'network_error' | 'timeout',
    count = 1,
    match?: (req: ParsedLlmRequest) => boolean,
    delayMs = 5000
  ): void {
    const respond: LlmStubResult =
      mode === 'network_error'
        ? { type: 'network_error', message: 'Simulated LLM network error' }
        : mode === 'timeout'
          ? { type: 'timeout', delayMs }
          : {
              type: 'http_error',
              status: Number(mode) as 401 | 429 | 503,
              body: JSON.stringify({ error: { message: `Simulated LLM HTTP ${mode}` } }),
            };
    this.addRule({ match, remaining: count, respond });
  }

  public setDefaultResponder(
    fn?: (req: ParsedLlmRequest) => LlmStubResult | Promise<LlmStubResult>
  ): void {
    this.defaultResponder = fn;
  }

  public clearRules(): void {
    this.rules = [];
  }

  public clearCalls(): void {
    this.calls = [];
  }

  public reset(): void {
    this.clearRules();
    this.clearCalls();
    this.defaultResponder = undefined;
  }

  public getCalls(): ParsedLlmRequest[] {
    return [...this.calls];
  }

  public getCallsByProvider(provider: AIProvider): ParsedLlmRequest[] {
    return this.calls.filter((c) => c.provider === provider);
  }

  private parseRequest(
    url: URL,
    detected: { provider: AIProvider; endpointType: 'chat' | 'models'; geminiModel?: string },
    init?: RequestInit
  ): ParsedLlmRequest {
    const headersObj = new Headers(init?.headers);
    const headersRecord: Record<string, string> = {};
    headersObj.forEach((v, k) => {
      headersRecord[k.toLowerCase()] = v;
    });

    const rawBody: Record<string, any> = init?.body ? JSON.parse(String(init.body)) : {};
    const authHeader = headersRecord['authorization'] || '';
    const bearerKey = authHeader.replace(/^Bearer\s+/i, '').trim();
    const apiKey =
      detected.provider === 'gemini' ? url.searchParams.get('key') || '' : bearerKey;

    let messages: NormalizedLlmMessage[] = [];
    let responseFormat: unknown;
    let model = detected.geminiModel || String(rawBody.model || '');

    if (detected.provider === 'gemini') {
      if (rawBody.systemInstruction?.parts) {
        const sysText = rawBody.systemInstruction.parts
          .map((p: any) => p.text ?? '')
          .join('\n');
        messages.push({ role: 'system', content: sysText });
      }
      if (Array.isArray(rawBody.contents)) {
        for (const c of rawBody.contents) {
          const text = Array.isArray(c.parts)
            ? c.parts.map((p: any) => p.text ?? '').join('\n')
            : '';
          messages.push({
            role: c.role === 'model' ? 'assistant' : 'user',
            content: text,
          });
        }
      }
      responseFormat =
        rawBody.generationConfig?.responseSchema ?? rawBody.generationConfig?.responseMimeType;
    } else {
      if (Array.isArray(rawBody.messages)) {
        messages = rawBody.messages.map((m: any) => ({
          role: m.role,
          content: m.content,
        }));
      }
      responseFormat = rawBody.response_format ?? rawBody.responseFormat;
    }

    return {
      provider: detected.provider,
      endpointType: detected.endpointType,
      url: url.toString(),
      model,
      apiKey,
      messages,
      responseFormat,
      rawBody,
      headers: headersRecord,
      timestamp: new Date().toISOString(),
    };
  }

  private consumeRule(req: ParsedLlmRequest): LlmStubRule | null {
    for (let i = 0; i < this.rules.length; i++) {
      const rule = this.rules[i];
      if (rule.match && !rule.match(req)) continue;
      const rem = rule.remaining ?? 1;
      if (rem <= 0) continue;
      if (Number.isFinite(rem)) {
        rule.remaining = rem - 1;
        if (rule.remaining <= 0) {
          this.rules.splice(i, 1);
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

  private formatProviderSuccess(provider: AIProvider, textPayload: string, status = 200): Response {
    const body =
      provider === 'gemini'
        ? {
            candidates: [
              {
                content: { role: 'model', parts: [{ text: textPayload }] },
                finishReason: 'STOP',
              },
            ],
          }
        : {
            id: `chatcmpl-${crypto.randomBytes(6).toString('hex')}`,
            object: 'chat.completion',
            choices: [
              {
                index: 0,
                message: { role: 'assistant', content: textPayload },
                finish_reason: 'stop',
              },
            ],
          };

    return new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  public handleFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> | null {
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    let url: URL;
    try {
      url = new URL(urlStr);
    } catch {
      return null;
    }

    const detected = detectProviderEndpoint(url);
    if (!detected) return null;

    return this.dispatchMatchedRequest(url, detected, init);
  }

  public async handleHttpRequest(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const matched = this.handleFetch(input, init);
    if (!matched) {
      throw new Error(`LlmStub received unmatched URL: ${String(input)}`);
    }
    return matched;
  }

  private async dispatchMatchedRequest(
    url: URL,
    detected: { provider: AIProvider; endpointType: 'chat' | 'models'; geminiModel?: string },
    init?: RequestInit
  ): Promise<Response> {
    const parsed = this.parseRequest(url, detected, init);
    this.calls.push(parsed);

    const allowedKeys = this.validApiKeys?.[parsed.provider];
    if (allowedKeys && !allowedKeys.includes(parsed.apiKey)) {
      const status = parsed.provider === 'gemini' ? 403 : 401;
      return new Response(
        JSON.stringify({ error: { message: 'Invalid API key in LlmStub' } }),
        { status, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (parsed.endpointType === 'models') {
      if (!parsed.apiKey) {
        const status = parsed.provider === 'gemini' ? 400 : 401;
        return new Response(JSON.stringify({ error: { message: 'Missing API key' } }), {
          status,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      const modelsPayload =
        parsed.provider === 'gemini'
          ? { models: [{ name: 'models/gemini-2.0-flash' }] }
          : { data: [{ id: 'mock-model' }] };
      return new Response(JSON.stringify(modelsPayload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const rule = this.consumeRule(parsed);
    let result: LlmStubResult;
    if (rule) {
      result = typeof rule.respond === 'function' ? await rule.respond(parsed) : rule.respond;
    } else if (this.defaultResponder) {
      result = await this.defaultResponder(parsed);
    } else {
      const lastMsg = parsed.messages[parsed.messages.length - 1]?.content;
      const preview = typeof lastMsg === 'string' ? lastMsg.slice(0, 120) : JSON.stringify(lastMsg).slice(0, 120);
      throw new Error(
        `[LlmStub] No matching rule queued for provider="${parsed.provider}" model="${parsed.model}" prompt="${preview}"`
      );
    }

    switch (result.type) {
      case 'json':
        return this.formatProviderSuccess(
          parsed.provider,
          JSON.stringify(result.data),
          result.status ?? 200
        );
      case 'text':
        return this.formatProviderSuccess(parsed.provider, result.text, result.status ?? 200);
      case 'malformed_json':
        return this.formatProviderSuccess(
          parsed.provider,
          result.rawText ?? '{ "malformed": ',
          200
        );
      case 'http_error':
        return new Response(
          result.body ?? JSON.stringify({ error: { message: `Simulated HTTP ${result.status}` } }),
          { status: result.status, headers: { 'Content-Type': 'application/json' } }
        );
      case 'network_error':
        throw new TypeError(result.message || 'Simulated LLM network error');
      case 'timeout': {
        await this.waitWithAbort(result.delayMs ?? 5000, init?.signal);
        return new Response(JSON.stringify({ error: { message: 'Simulated LLM gateway timeout' } }), {
          status: 504,
          headers: { 'Content-Type': 'application/json' },
        });
      }
    }
  }
}
