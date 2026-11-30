// ====================================================================
// INNOICA WhatsApp Agents v2.2 — Vision Service (Multi-Provider Abstraction)
// Primary: Cloudflare Workers AI (@cf/meta/llama-3.2-11b-vision-instruct)
// Fallback: Google Gemini API
// Features: Deduplication cache (SHA-256), Quota logging, Memory sanitization
// ====================================================================

import crypto from 'node:crypto';
import type { VisionAnalysisResult } from '@innoica/shared';
import { createWorkerSupabaseClient } from '@innoica/database';

export interface VisionServiceOptions {
  cloudflareAccountId?: string;
  cloudflareApiToken?: string;
  geminiApiKey?: string;
}

export class VisionService {
  private cloudflareAccountId: string;
  private cloudflareApiToken: string;
  private geminiApiKey: string;
  private supabase = createWorkerSupabaseClient();
  private cache = new Map<string, { result: VisionAnalysisResult; expiresAt: number }>();
  private readonly CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

  constructor(options?: VisionServiceOptions) {
    this.cloudflareAccountId =
      options?.cloudflareAccountId ||
      process.env.CLOUDFLARE_ACCOUNT_ID ||
      '';
    this.cloudflareApiToken =
      options?.cloudflareApiToken ||
      process.env.CLOUDFLARE_AI_TOKEN ||
      process.env.CLOUDFLARE_API_TOKEN ||
      '';
    this.geminiApiKey =
      options?.geminiApiKey ||
      process.env.GEMINI_API_KEY ||
      '';
  }

  /**
   * Calcule le hash SHA-256 du buffer pour la déduplication
   */
  public computeImageHash(buffer: Buffer): string {
    return crypto.createHash('sha256').update(buffer).digest('hex');
  }

  /**
   * Analyse une image avec le fournisseur principal (Cloudflare) puis fallback (Gemini)
   */
  public async analyzeImage(params: {
    agentId: string;
    imageBuffer: Buffer;
    mimeType?: string;
    caption?: string;
    language?: 'fr' | 'en';
  }): Promise<VisionAnalysisResult> {
    const { agentId, imageBuffer, mimeType = 'image/jpeg', caption, language = 'fr' } = params;
    const t0 = Date.now();
    const hash = this.computeImageHash(imageBuffer);

    // 1. Vérification du cache de déduplication
    const cached = this.cache.get(hash);
    if (cached && cached.expiresAt > Date.now()) {
      return {
        ...cached.result,
        processingMs: 0,
      };
    }

    const promptText =
      language === 'en'
        ? `Describe this image thoroughly in concise English. 1) Identify visible objects, people, products, or scenes. 2) Extract any visible text, labels, signs, or numbers (OCR). 3) Note condition, setting, and key attributes.${caption ? ` User caption: "${caption}". Answer any question asked in the caption.` : ''}`
        : `Décris cette image précisément en français concis. 1) Identifie les objets, scènes, produits ou personnes visibles. 2) Retranscris tous les textes, étiquettes, affiches ou chiffres visibles (OCR). 3) Précise le contexte, l'état ou les caractéristiques notables.${caption ? ` Légende de l'utilisateur : "${caption}". Réponds à toute question posée dans la légende.` : ''}`;

    let lastError: Error | null = null;

    // 2. Fournisseur principal : Cloudflare Workers AI (@cf/meta/llama-3.2-11b-vision-instruct)
    if (this.cloudflareAccountId && this.cloudflareApiToken) {
      try {
        const cfResult = await this.callCloudflareVision(imageBuffer, promptText);
        const processingMs = Date.now() - t0;
        const result: VisionAnalysisResult = {
          provider: 'cloudflare',
          model: '@cf/meta/llama-3.2-11b-vision-instruct',
          description: cfResult.description,
          detectedText: cfResult.detectedText,
          detectedObjects: cfResult.detectedObjects,
          tokensUsed: cfResult.tokensUsed,
          processingMs,
        };

        // Sauvegarde dans le cache de déduplication
        this.cache.set(hash, { result, expiresAt: Date.now() + this.CACHE_TTL_MS });

        // Journalisation de la consommation côté serveur
        await this.logUsage(agentId, 'image', 'cloudflare', hash, imageBuffer.length, processingMs, cfResult.tokensUsed);

        return result;
      } catch (cfErr: any) {
        console.warn(`[VisionService] Échec Cloudflare Workers AI (${cfErr.message}). Tentative fallback Gemini...`);
        lastError = cfErr;
      }
    }

    // 3. Fournisseur complémentaire / Fallback : Google Gemini API
    if (this.geminiApiKey) {
      try {
        const geminiResult = await this.callGeminiVision(imageBuffer, mimeType, promptText);
        const processingMs = Date.now() - t0;
        const result: VisionAnalysisResult = {
          provider: 'gemini',
          model: 'gemini-2.5-flash-image',
          description: geminiResult.description,
          detectedText: geminiResult.detectedText,
          detectedObjects: geminiResult.detectedObjects,
          tokensUsed: geminiResult.tokensUsed,
          processingMs,
        };

        this.cache.set(hash, { result, expiresAt: Date.now() + this.CACHE_TTL_MS });
        await this.logUsage(agentId, 'image', 'gemini', hash, imageBuffer.length, processingMs, geminiResult.tokensUsed);

        return result;
      } catch (gemErr: any) {
        console.error(`[VisionService] Échec fallback Gemini (${gemErr.message})`);
        lastError = gemErr;
      }
    }

    throw new Error(
      `Échec d'analyse visuelle par tous les fournisseurs disponibles: ${lastError?.message || 'Services indisponibles'}`
    );
  }

  /**
   * Appel direct à Cloudflare Workers AI
   */
  private async callCloudflareVision(
    imageBuffer: Buffer,
    prompt: string
  ): Promise<{ description: string; detectedText?: string; detectedObjects?: string[]; tokensUsed: number }> {
    const endpoint = `https://api.cloudflare.com/client/v4/accounts/${this.cloudflareAccountId}/ai/run/@cf/meta/llama-3.2-11b-vision-instruct`;

    const imageArray = Array.from(imageBuffer);

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.cloudflareApiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        prompt,
        image: imageArray,
      }),
      signal: AbortSignal.timeout(30000),
    });

    if (!response.ok) {
      const errorBody = await response.text().catch(() => '');
      throw new Error(`Cloudflare AI HTTP ${response.status}: ${errorBody.slice(0, 200)}`);
    }

    const data = (await response.json()) as any;
    if (!data.success && data.errors?.length) {
      throw new Error(`Cloudflare AI Error: ${data.errors[0]?.message || 'Unknown error'}`);
    }

    const description = data.result?.response || data.result?.description || '';
    const tokensUsed = data.result?.usage?.total_tokens || 0;

    return {
      description,
      tokensUsed,
    };
  }

  /**
   * Appel direct à Google Gemini Vision (Fallback)
   */
  private async callGeminiVision(
    imageBuffer: Buffer,
    mimeType: string,
    prompt: string
  ): Promise<{ description: string; detectedText?: string; detectedObjects?: string[]; tokensUsed: number }> {
    // Essayer les modèles multimodaux supportés
    const models = ['gemini-flash-latest', 'gemini-2.5-flash-image', 'gemini-3.8-flash'];
    const base64Data = imageBuffer.toString('base64');
    let lastErr: Error | null = null;

    for (const model of models) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${this.geminiApiKey}`;
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  { text: prompt },
                  {
                    inlineData: {
                      mimeType,
                      data: base64Data,
                    },
                  },
                ],
              },
            ],
          }),
          signal: AbortSignal.timeout(30000),
        });

        const data = (await res.json()) as any;
        if (!res.ok || data.error) {
          throw new Error(data.error?.message || `HTTP ${res.status}`);
        }

        const candidateText = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (candidateText) {
          const tokensUsed = (data.usageMetadata?.totalTokenCount as number) || 0;
          return {
            description: candidateText,
            tokensUsed,
          };
        }
      } catch (err: any) {
        lastErr = err;
      }
    }

    throw lastErr || new Error('Tous les modèles Gemini ont échoué');
  }

  /**
   * Log d'utilisation pour le suivi des quotas
   */
  private async logUsage(
    agentId: string,
    mediaType: string,
    provider: string,
    fileHash: string,
    fileSizeBytes: number,
    processingMs: number,
    tokensUsed: number
  ): Promise<void> {
    try {
      await this.supabase.rpc('worker_log_media_usage', {
        p_agent_id: agentId,
        p_media_type: mediaType,
        p_provider: provider,
        p_file_hash: fileHash,
        p_file_name: null,
        p_file_size_bytes: fileSizeBytes,
        p_processing_ms: processingMs,
        p_tokens_used: tokensUsed,
        p_cost_usd: 0,
        p_worker_secret: process.env.WORKER_INTERNAL_SECRET || null,
      });
    } catch {
      // Échec de logging silencieux
    }
  }
}
