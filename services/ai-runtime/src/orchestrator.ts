// ====================================================================
// INNOICA Agent Studio — AI Orchestrator, Free Quotas, Watermark,
// Dual-Level Memory & Atomic Human Takeover Guard
// ====================================================================

import crypto from 'node:crypto';
import { createWorkerSupabaseClient } from '@innoica/database';
import {
  AI_PROVIDERS_CONFIG,
  AIProvider,
  applyPlanWatermark,
  ClarificationState,
  isKnowledgeChunkAllowedForConversation,
  KnowledgeMetadata,
  KnowledgePurpose,
  KnowledgeScope,
  parseKnowledgeMetadata,
  resolveOfficialAppUrl,
  resolveVoiceCapabilities,
  sanitizeKnowledgeContent,
  VISION_FALLBACK_MESSAGES,
  VoiceMessageMetadata,
} from '@innoica/shared';
import { decryptSecret, DocumentService } from '@innoica/shared/server';
import { dispatchLLMCall, LLMContentPart, LLMMessage } from './adapters/index.js';
import {
  buildCatalogContextBlock,
  CatalogContextPayload,
  CatalogProduct,
  extractAndValidateAlternativeProductDispatches,
} from './catalog-context.js';
import { VisionService } from './vision/vision-service.js';

import {
  buildVoiceSystemDirectives,
  decideVoicePreLlmAction,
  detectSensitiveActionIntent,
  mergeClarificationState,
  parseAndStripVoiceState,
  resolveDominantLanguage,
} from './voice-comprehension.js';

export function stripEmojis(text: string): string {
  if (!text) return text;
  return text
    .replace(
      /[\u{1F300}-\u{1FAFF}\u{1F600}-\u{1F64F}\u{1F680}-\u{1F6FF}\u{2600}-\u{27BF}\u{2300}-\u{23FF}\u{2B50}\u{2B55}\u{FE0E}\u{FE0F}\u{1F900}-\u{1F9FF}\u{1F1E6}-\u{1F1FF}]/gu,
      ''
    )
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

export interface VoiceAnalysisInput {
  messageId?: string;
  waMessageId?: string;
  entitlementBlocked?: boolean;
  preferredLanguage?: 'fr' | 'en' | string | null;
  voiceMetadata?: VoiceMessageMetadata;
  speechSignals?: Record<string, unknown>;
}

export interface ImageAnalysisInput {
  mimeType: string;
  base64Data?: string;
  caption?: string;
  isCorrupted?: boolean;
}

export interface DocumentAnalysisInput {
  fileName: string;
  mimeType: string;
  fileSizeBytes?: number;
  format?: string;
  extractedText?: string;
  summary?: string;
  isStandalone?: boolean;
}

export function extractRawUserMessage(incomingMessage: string, rawIncomingMessage?: string): string {
  if (rawIncomingMessage && rawIncomingMessage.trim()) {
    return rawIncomingMessage.trim();
  }
  let text = incomingMessage || '';
  if (text.startsWith('[Message dans le groupe WhatsApp ')) {
    const firstNewline = text.indexOf('\n');
    if (firstNewline !== -1) {
      text = text.slice(firstNewline + 1);
    }
  }
  const footerMarkers = [
    '\n[Consignes spécifiques du groupe]',
    '\n[Action demandée:',
    '\n(Consigne:',
  ];
  let cutIndex = text.length;
  for (const marker of footerMarkers) {
    const idx = text.indexOf(marker);
    if (idx !== -1 && idx < cutIndex) {
      cutIndex = idx;
    }
  }
  return text.slice(0, cutIndex).trim();
}

export interface GenerateResponseInput {
  agentId: string;
  conversationId: string;
  contactPhoneNumber: string;
  replyJid?: string;
  incomingMessage: string;
  rawIncomingMessage?: string;
  incomingMessageType?: 'text' | 'audio' | 'image' | 'document';
  voiceContext?: VoiceAnalysisInput;
  imageContext?: ImageAnalysisInput;
  documentContext?: DocumentAnalysisInput;
  idempotencyKey?: string;
  quotedMessageId?: string;
  participantJid?: string;
  mentions?: string[];
  isGroup?: boolean;
}

export interface GenerateResponseOutput {
  success: boolean;
  reply?: string;
  messageId?: string;
  abortedReason?: string;
  quotaBlocked?: boolean;
  timings?: {
    totalMs: number;
    ctxMs: number;
    quotaMs: number;
    llmMs: number;
    waMs: number;
  };
}

function buildVisionSystemDirectives(options: {
  isVisionInput: boolean;
  language: 'fr' | 'en';
}): string {
  if (!options.isVisionInput) return '';

  if (options.language === 'en') {
    return `\n<vision_directives>
DIRECTIVES FOR VISUAL AND IMAGE UNDERSTANDING (INVIOLABLE):
1. The user has sent a photograph/image directly via WhatsApp. Carefully analyze all visual elements (objects, text, labels, models, condition).
2. Compare the identified visual items with the official products and data available in <connaissances_autorisees> / catalog.
3. STRICT ANTI-HALLUCINATION POLICY: Never invent, extrapolate, or hallucinate product prices, discounts, stock availability, or non-existent catalog items. If a product in the image is not in your authorized knowledge base or catalog, explicitly state that you cannot confirm its price or availability and offer to connect the user with the team.
4. When identifying a product, mention its exact name, specifications, and verified details present in your authorized knowledge base.
</vision_directives>\n`;
  }

  return `\n<vision_directives>
DIRECTIVES DE COMPRÉHENSION VISUELLE ET D'ANALYSE D'IMAGE (INVIOLABLES) :
1. L'utilisateur a envoyé une photo/image directement via WhatsApp. Analyse attentivement tous les éléments visuels (objets, textes, étiquettes, modèles, état).
2. Compare les articles identifiés avec les produits et données officielles disponibles dans <connaissances_autorisees> / catalogue de l'entreprise.
3. RÈGLE STRICTE ANTI-HALLUCINATION : N'invente JAMAIS, n'extrapole jamais et n'hallucine jamais de prix, de promotions, de stocks disponibles ou d'articles inexistants dans le catalogue. Si le produit visible sur l'image n'est pas présent dans tes connaissances autorisées, indique poliment que tu ne peux pas confirmer son prix ou sa disponibilité et propose d'orienter le client vers l'équipe commerciale.
4. Si le produit correspond à un article officiel vérifié, cite son nom exact, ses caractéristiques et les détails confirmés dans tes connaissances autorisées.
</vision_directives>\n`;
}

export class AIOrchestrator {
  private supabase = createWorkerSupabaseClient();
  private whatsappWorkerUrl: string;
  public visionService: VisionService;
  public documentService: DocumentService;

  constructor(
    whatsappWorkerUrl = process.env.WHATSAPP_WORKER_URL || 'http://localhost:4001',
    options?: { visionService?: VisionService; documentService?: DocumentService }
  ) {
    this.whatsappWorkerUrl = whatsappWorkerUrl;
    this.visionService = options?.visionService || new VisionService();
    this.documentService = options?.documentService || new DocumentService();
  }

  private getWorkerSecret(): string | null {
    return process.env.WORKER_INTERNAL_SECRET || null;
  }

  public async generateAndSendResponse(input: GenerateResponseInput): Promise<GenerateResponseOutput> {
    try {
      return await this.executeGenerateAndSendResponse(input);
    } finally {
      if (input.imageContext?.base64Data) {
        input.imageContext.base64Data = '';
        delete (input.imageContext as any).base64Data;
      }
    }
  }

  private async executeGenerateAndSendResponse(input: GenerateResponseInput): Promise<GenerateResponseOutput> {
    const t0 = Date.now();
    const { agentId, conversationId, contactPhoneNumber, replyJid, incomingMessage } = input;
    const workerSecret = this.getWorkerSecret();
    const idempotencyKey =
      input.idempotencyKey ||
      `req:${conversationId}:${crypto
        .createHash('sha256')
        .update(`${contactPhoneNumber}:${incomingMessage}:${Date.now()}`)
        .digest('hex')
        .slice(0, 24)}`;

    // 1. Récupérer le contexte complet via RPC sécurisée (compatible RLS)
    const tCtx0 = Date.now();
    const { data: ctx, error: ctxErr } = await this.supabase.rpc('worker_get_ai_context', {
      p_agent_id: agentId,
      p_conversation_id: conversationId,
      p_worker_secret: workerSecret,
    });
    const tCtx = Date.now() - tCtx0;

    if (ctxErr || !ctx || !ctx.ok) {
      return {
        success: false,
        abortedReason: ctxErr?.message || ctx?.error || `Impossible de charger le contexte agent ${agentId}`,
      };
    }

    const agent = ctx.agent;
    const conv = ctx.conversation;
    const cred = ctx.credential;
    const plan = ctx.plan;
    const settings = ctx.settings;

    if (!agent || (agent.status !== 'active' && agent.status !== 'connected')) {
      return { success: false, abortedReason: `Agent non actif (statut: ${agent?.status})` };
    }

    if (plan?.workspace_status === 'suspended') {
      await this.logExecution(
        agent.workspace_id,
        agentId,
        'warn',
        'workspace_suspended',
        'Réponse bloquée car le workspace est suspendu.'
      );
      return { success: false, abortedReason: 'Workspace suspendu par l’administration.' };
    }

    // 2. Vérification 1 : Mode de contrôle conversationnel (Human Takeover & Auto-Recovery)
    if (!conv || conv.control_mode === 'paused') {
      return {
        success: false,
        abortedReason: `Réponse IA bloquée : mode de conversation = ${conv?.control_mode || 'introuvable'}`,
      };
    }

    if (conv.control_mode === 'human_takeover') {
      const incomingText = input.incomingMessage || '';
      const hasIntent = /^(bonjour|bonsoir|salut|hello|hi|hey|coucou|yo|commander|commande|achat|acheter|prix|tarif|combien|dispo|disponible|stock|catalogue|menu|infos?|aide|svp|merci|https?:\/\/|www\.)/i.test(
        incomingText.trim()
      );
      const lastActivity = conv.last_message_at || (conv as any).updated_at;
      const isInactive = !lastActivity || Date.now() - new Date(lastActivity).getTime() > 15 * 60 * 1000;

      if (hasIntent || isInactive) {
        console.info(
          `[AI-Runtime] Auto-récupération du mode IA pour conversation ${conv.id} (hasIntent=${hasIntent}, isInactive=${isInactive}). Reprise active.`
        );
        conv.control_mode = 'ai_active';
        try {
          await this.supabase
            .from('conversations')
            .update({
              control_mode: 'ai_active',
              updated_at: new Date().toISOString(),
            })
            .eq('id', conv.id);
        } catch (err: any) {
          console.warn(`[AI-Runtime] Erreur update control_mode: ${err?.message}`);
        }
      } else {
        return {
          success: false,
          abortedReason: `Réponse IA bloquée : mode de conversation = human_takeover`,
        };
      }
    }

    const isAudioInput = input.incomingMessageType === 'audio';
    const isImageInput = input.incomingMessageType === 'image';
    const voiceCaps = resolveVoiceCapabilities({
      planSlug: ctx.voiceEntitlement?.planSlug || plan?.plan_slug,
      capabilities: ctx.voiceEntitlement?.capabilities,
      subscriptionStatus: plan?.subscription_status,
    });
    const hasVoiceUnderstanding =
      Boolean(ctx.voiceEntitlement?.hasVoiceUnderstanding) &&
      voiceCaps.voice_message_understanding &&
      !input.voiceContext?.entitlementBlocked;

    const activeLanguage = resolveDominantLanguage({
      detectedLanguage: input.voiceContext?.voiceMetadata?.detectedLanguage,
      preferredLanguage: input.voiceContext?.preferredLanguage || conv.preferred_language,
      agentLanguage: agent.primary_language,
      incomingText: incomingMessage,
    });

    let isModelVisionCapable = false;
    if (agent.ai_provider && agent.ai_model) {
      const providerCfg = (AI_PROVIDERS_CONFIG as any)[agent.ai_provider];
      const modelCfg = providerCfg?.models?.find((m: any) => m.id === agent.ai_model);
      isModelVisionCapable = Boolean(modelCfg?.isVision);
    }

    let preDecision: {
      action: 'run_llm' | 'send_static';
      comprehensionStatus: 'sufficient' | 'partial' | 'insufficient';
      reason?: string;
      staticReply?: string;
    };
    let visionAnalysisDescription: string | null = null;

    if (isAudioInput) {
      preDecision = decideVoicePreLlmAction({
        hasVoiceUnderstanding,
        qualityCategory: input.voiceContext?.voiceMetadata?.qualityCategory,
        transcript: incomingMessage,
        language: activeLanguage,
      });
    } else if (isImageInput) {
      if (input.imageContext?.isCorrupted) {
        preDecision = {
          action: 'send_static',
          comprehensionStatus: 'insufficient',
          reason: 'corrupted_image',
          staticReply:
            VISION_FALLBACK_MESSAGES.corrupted_image[activeLanguage === 'en' ? 'en' : 'fr'],
        };
      } else if (!isModelVisionCapable) {
        // Le modèle conversationnel principal n'a pas de vision (ex: Groq)
        // -> Utiliser VisionService (Cloudflare Workers AI / Gemini) pour analyser l'image de manière indépendante
        if (input.imageContext?.base64Data) {
          try {
            const imgBuffer = Buffer.from(input.imageContext.base64Data, 'base64');
            const vRes = await this.visionService.analyzeImage({
              agentId,
              imageBuffer: imgBuffer,
              mimeType: input.imageContext.mimeType,
              caption: input.imageContext.caption || incomingMessage,
              language: activeLanguage === 'en' ? 'en' : 'fr',
            });
            visionAnalysisDescription = vRes.description;
            preDecision = {
              action: 'run_llm',
              comprehensionStatus: 'sufficient',
            };
          } catch (vErr: any) {
            console.warn(`[AI-Runtime] VisionService fallback error: ${vErr?.message}`);
            preDecision = {
              action: 'send_static',
              comprehensionStatus: 'insufficient',
              reason: 'unsupported_model',
              staticReply:
                VISION_FALLBACK_MESSAGES.unsupported_model[activeLanguage === 'en' ? 'en' : 'fr'],
            };
          }
        } else {
          preDecision = {
            action: 'send_static',
            comprehensionStatus: 'insufficient',
            reason: 'unsupported_model',
            staticReply:
              VISION_FALLBACK_MESSAGES.unsupported_model[activeLanguage === 'en' ? 'en' : 'fr'],
          };
        }
      } else {
        preDecision = {
          action: 'run_llm',
          comprehensionStatus: 'sufficient',
        };
      }
    } else if (input.incomingMessageType === 'document') {
      const docCtx = input.documentContext;
      if (docCtx?.isStandalone) {
        const standalonePrompt = this.documentService.generateStandaloneFilePrompt(
          {
            format: (docCtx.format as any) || 'pdf',
            fileName: docCtx.fileName,
            fileSizeBytes: docCtx.fileSizeBytes || 0,
            text: docCtx.extractedText || '',
            summary: docCtx.summary || '',
          },
          activeLanguage === 'en' ? 'en' : 'fr'
        );
        preDecision = {
          action: 'send_static',
          comprehensionStatus: 'sufficient',
          staticReply: standalonePrompt,
        };
      } else {
        preDecision = { action: 'run_llm', comprehensionStatus: 'sufficient' };
      }
    } else {
      preDecision = { action: 'run_llm', comprehensionStatus: 'sufficient' };
    }

    // 3. Déchiffrer la clé API BYOK (requis uniquement si appel LLM nécessaire)
    let apiKey = '';
    if (preDecision.action === 'run_llm') {
      if (cred && cred.encrypted_api_key) {
        try {
          apiKey = decryptSecret(cred.encrypted_api_key);
        } catch {
          await this.logExecution(
            agent.workspace_id,
            agentId,
            'error',
            'byok_decrypt_failed',
            'Impossible de déchiffrer la clé API BYOK'
          );
          return { success: false, abortedReason: 'Erreur de déchiffrement de la clé API client' };
        }
      }

      if (!apiKey) {
        await this.logExecution(
          agent.workspace_id,
          agentId,
          'error',
          'byok_missing',
          'Aucune clé API BYOK valide configurée pour cet agent'
        );
        return { success: false, abortedReason: 'Clé API BYOK manquante' };
      }
    }

    // 4. RÉSERVATION ATOMIQUE DU QUOTA (Free: 5 nouvelles conv/j, 10 réponses/conv/j en Africa/Douala)
    const tQuota0 = Date.now();
    const { data: quotaRes, error: quotaErr } = await this.supabase.rpc('reserve_ai_reply_quota', {
      p_workspace_id: agent.workspace_id,
      p_agent_id: agentId,
      p_conversation_id: conversationId,
      p_contact_phone: contactPhoneNumber,
      p_idempotency_key: idempotencyKey,
      p_worker_secret: workerSecret,
    });
    const tQuota = Date.now() - tQuota0;

    if (quotaErr || !quotaRes) {
      await this.logExecution(
        agent.workspace_id,
        agentId,
        'error',
        'quota_check_error',
        `Erreur vérification quota serveur: ${quotaErr?.message || 'inconnue'}`
      );
      return { success: false, abortedReason: 'Erreur vérification quota serveur' };
    }

    if (!quotaRes.allowed) {
      const reason = String(quotaRes.reason || 'quota_blocked');
      await this.logExecution(
        agent.workspace_id,
        agentId,
        'warn',
        reason,
        reason === 'daily_workspace_replies_quota_reached'
          ? `Quota Free atteint : ${quotaRes.usedWorkspaceReplies || 10}/10 réponses du bot consommées pour aujourd'hui (${quotaRes.periodDate} Africa/Douala).`
          : reason === 'daily_new_conversations_quota_reached'
          ? `Quota Free atteint : ${quotaRes.usedNewConversations}/${quotaRes.maxNewConversations} nouvelles conversations aujourd'hui (${quotaRes.periodDate} Africa/Douala).`
          : `Quota Free atteint dans cette conversation : ${quotaRes.usedConvReplies}/${quotaRes.maxConvReplies} réponses IA aujourd'hui (${quotaRes.periodDate} Africa/Douala).`
      );
      return {
        success: false,
        quotaBlocked: true,
        abortedReason: reason,
      };
    }

    // 5. Génération de la réponse (statique si Free/échec vocal ou appel BYOK LLM)
    let cleanReply = preDecision.staticReply || '';
    let parsedVoiceState: ReturnType<typeof parseAndStripVoiceState>['parsedState'] = null;
    let catalogPayloadData: CatalogContextPayload | null = null;
    let verifiedAlternativeProductsToSend: CatalogProduct[] = [];
    const sensitiveIntent = detectSensitiveActionIntent(incomingMessage);
    const existingClarificationState = (conv.clarification_state || null) as ClarificationState | null;
    let tLlm = 0;

    if (preDecision.action === 'run_llm') {
      let memoryContext = '';
      const contactMemories: Array<{ key: string; value: string }> = ctx.contactMemories || [];
      const convMemories: Array<{ key: string; value: string }> = ctx.conversationMemories || [];

      if (agent.is_memory_enabled && contactMemories.length > 0) {
        memoryContext +=
          `\nMémoire durable du contact :\n` +
          contactMemories.map((m) => `- ${m.key} : ${m.value}`).join('\n');
      }

      if (agent.is_memory_enabled && convMemories.length > 0) {
        memoryContext +=
          `\nMémoire contextuelle de la conversation :\n` +
          convMemories.map((m) => `- ${m.key} : ${m.value}`).join('\n');
      }

      const isGroup = Boolean(replyJid?.endsWith('@g.us') || contactPhoneNumber?.endsWith('@g.us') || (ctx as any)?.isGroup);
      const groupJid = replyJid?.endsWith('@g.us')
        ? replyJid
        : (contactPhoneNumber?.endsWith('@g.us') ? contactPhoneNumber : ((ctx as any)?.groupJid || null));

      let knowledgeContext = '';
      let hasTrainingKnowledge = false;
      let hasDeepResearchKnowledge = false;
      let hasGroupManagementKnowledge = false;

      const rawChunks: Array<{
        title?: string;
        source_type?: string;
        source_url?: string | null;
        chunk_index?: number;
        content: string;
        scope?: KnowledgeScope;
        purpose?: KnowledgePurpose;
        usage_context?: string | null;
        target_group_jids?: string[];
      }> = ctx.knowledgeChunks || [];

      const allowedChunks: Array<{
        title: string;
        sourceType: string;
        sourceUrl: string | null;
        scope: KnowledgeScope;
        purpose: KnowledgePurpose;
        usageContext: string;
        cleanContent: string;
      }> = [];

      for (const c of rawChunks) {
        const parsed = parseKnowledgeMetadata(c.content);
        const effectiveScope = c.scope || parsed.metadata.scope || 'all';
        const effectivePurpose = c.purpose || parsed.metadata.purpose || 'general';
        const effectiveUsageContext = c.usage_context || parsed.metadata.usageContext || '';
        const effectiveTargetGroups = c.target_group_jids || parsed.metadata.targetGroupJids || [];
        const cleanContent = parsed.content;

        const meta: KnowledgeMetadata = {
          scope: effectiveScope,
          purpose: effectivePurpose,
          usageContext: effectiveUsageContext,
          targetGroupJids: effectiveTargetGroups,
        };

        if (isKnowledgeChunkAllowedForConversation(meta, isGroup, groupJid)) {
          allowedChunks.push({
            title: c.title || 'Document',
            sourceType: (c.source_type || 'info').toUpperCase(),
            sourceUrl: c.source_url || null,
            scope: effectiveScope,
            purpose: effectivePurpose,
            usageContext: effectiveUsageContext,
            cleanContent,
          });

          if (effectivePurpose === 'training') hasTrainingKnowledge = true;
          if (effectivePurpose === 'deep_research') hasDeepResearchKnowledge = true;
          if (effectivePurpose === 'group_management') hasGroupManagementKnowledge = true;
        }
      }

      if (allowedChunks.length > 0) {
        knowledgeContext =
          `\n<connaissances_autorisees>\n` +
          `DOCUMENTS ET CONNAISSANCES OFFICIELLES (À UTILISER EN PRIORITÉ ABSOLUE) :\n` +
          allowedChunks
            .map((c, i) => {
              const urlTag = c.sourceUrl ? ` | Lien : ${c.sourceUrl}` : '';
              const purposeLabel =
                c.purpose === 'training'
                  ? 'Formation & Pédagogie'
                  : c.purpose === 'deep_research'
                  ? 'Recherche Approfondie'
                  : c.purpose === 'group_management'
                  ? 'Gestion & Animation de Groupe'
                  : 'Général';
              const contextTag = c.usageContext ? `\n[Directives de contexte pour ce document] : ${c.usageContext}` : '';
              return `[Source ${i + 1} : "${c.title}" (${c.sourceType}) | Vocation : ${purposeLabel}${urlTag}]${contextTag}\n${sanitizeKnowledgeContent(c.cleanContent)}`;
            })
            .join('\n\n') +
          `\n</connaissances_autorisees>\n`;
      }

      const recentMessages: Array<{
        sender_type: string;
        message_type?: string;
        voice_metadata?: VoiceMessageMetadata;
        content: string;
      }> = ctx.recentMessages || [];

      const historyMessages: LLMMessage[] = recentMessages.map((m) => {
        const prefix =
          m.message_type === 'audio' && m.sender_type === 'contact'
            ? `[Message vocal ${m.voice_metadata?.detectedLanguage || activeLanguage}] `
            : '';
        let content = `${prefix}${m.content || ''}`;
        // Limiter la taille des messages individuels d'historique pour éviter le débordement de contexte/TPM
        if (content.length > 2000) {
          content = `${content.slice(0, 1800)}... [contenu historique condensé]`;
        }
        return {
          role: m.sender_type === 'contact' ? 'user' : 'assistant',
          content,
        };
      });

      const traits = Array.isArray(agent.personality_traits)
        ? agent.personality_traits.join(', ')
        : '';

      const voiceDirectives = buildVoiceSystemDirectives({
        isVoiceInput: isAudioInput,
        language: activeLanguage,
        qualityCategory: input.voiceContext?.voiceMetadata?.qualityCategory,
        clarificationState: existingClarificationState,
        sensitiveIntent,
      });

      const visionDirectives = buildVisionSystemDirectives({
        isVisionInput: isImageInput,
        language: activeLanguage === 'en' ? 'en' : 'fr',
      });

      // Milestone 5 — live native catalog (Commerce plan only, failures are non-fatal)
      let catalogContext = '';
      try {
        const { data: catalogPayload } = await this.supabase.rpc('worker_get_catalog_context', {
          p_workspace_id: agent.workspace_id,
          p_query: incomingMessage || null,
          p_limit: 35,
          p_worker_secret: workerSecret,
        });
        catalogPayloadData = catalogPayload as CatalogContextPayload;
        catalogContext = buildCatalogContextBlock(
          catalogPayloadData,
          process.env.NEXT_PUBLIC_APP_URL || process.env.PUBLIC_APP_URL || 'https://innoica.cbservices.services'
        );
      } catch (catalogErr: any) {
        console.warn('[AI-Runtime] Catalogue indisponible (ignoré):', catalogErr?.message);
      }

      // Injection documentaire et analyse visuelle externe
      let documentContextBlock = '';
      if (input.incomingMessageType === 'document' && input.documentContext?.extractedText) {
        documentContextBlock = `\n<document_content>\nDOCUMENT TRANSMIS PAR L'UTILISATEUR : "${input.documentContext.fileName}" (Format : ${input.documentContext.format || 'document'})\nContenu extrait :\n${input.documentContext.extractedText}\n</document_content>\n`;
      }

      let visionExternalContext = '';
      if (visionAnalysisDescription) {
        visionExternalContext = `\n<vision_analysis>\nANALYSE VISUELLE INDÉPENDANTE DU MOTEUR DE VISION (Objets, scènes et OCR de l'image reçue) :\n${visionAnalysisDescription}\n</vision_analysis>\n`;
      }

      let specializedDirectives = '';
      if (hasTrainingKnowledge) {
        specializedDirectives += `\nDIRECTIVES PÉDAGOGIQUES ET FORMATION :
- Des documents de formation sont présents dans <connaissances_autorisees>. Adopte une posture de formateur pédagogue, méthodique et encourageant.
- Explique les concepts de façon structurée et progressive en te basant sur le matériel fourni. Si des directives de contexte spécifiques accompagnent la source, respecte-les rigoureusement.`;
      }
      if (hasDeepResearchKnowledge) {
        specializedDirectives += `\nDIRECTIVES DE RECHERCHE APPROFONDIE :
- Pour les documents marqués "Recherche Approfondie", fournis des analyses rigoureuses, détaillées et argumentées basées sur les faits et données documentaires.`;
      }
      if (hasGroupManagementKnowledge) {
        specializedDirectives += `\nDIRECTIVES DE GESTION ET MODÉRATION DE GROUPE :
- Applique fidèlement les règles de communauté, consignes de cadrage et orientations prévues dans les documents de gestion de groupe pour orienter les participants.`;
      }

      const systemPromptContent = `${agent.system_prompt}

Traits de personnalité : ${traits || 'Professionnel, courtois'}
Langue détectée pour cet échange : ${activeLanguage === 'en' ? 'Anglais (English)' : 'Français'}
${memoryContext}
${knowledgeContext}${catalogContext}${documentContextBlock}${visionExternalContext}${voiceDirectives}${visionDirectives}${specializedDirectives}
RÈGLES ET DIRECTIVES OPÉRATIONNELLES INVIOLABLES :
1. RÈGLE LINGUISTIQUE STRICTE : Tu DOIS IMPÉRATIVEMENT répondre dans la langue exacte utilisée par le client (s'il écrit ou parle en français, réponds en français ; s'il s'exprime en anglais, réponds en anglais ; s'il emploie une autre langue ou un mélange, adapte-toi fidèlement et réponds dans sa langue).
2. EXPLOITATION TOTALE DES CONNAISSANCES : Tu DOIS impérativement t'appuyer sur l'ensemble des connaissances fournies dans <connaissances_autorisees> (FAQ, fiches produits, documents TXT/PDF, sites web et liens d'entreprise). Réponds avec les informations réelles (services, tarifs, coordonnées, horaires). Si un lien web pertinent est indiqué dans les sources, fournis-le au client pour l'orienter.
3. CONCISION ET FORMAT WHATSAPP : Formule des messages courts, limpides et agréables à lire sur mobile (WhatsApp).
4. SÉCURITÉ : Ne simule jamais d'action externe ni de validation de rendez-vous ou transaction sans confirmation humaine. Si une information très spécifique est totalement absente de tes connaissances, reconnais-le poliment et propose d'orienter le client vers l'équipe.
5. FIABILITÉ ET VÉRACITÉ ABSOLUE (SECTION 10) :
- N'invente JAMAIS une information pour combler un manque.
- Indique clairement et poliment lorsqu'une information n'est pas connue dans tes connaissances ou ton catalogue.
- Demande des précisions lorsque la question de l'utilisateur est ambiguë ou incomplète.
- Distingue formellement les faits vérifiés présents dans tes connaissances de tes déductions logiques.
- Ne prétends JAMAIS avoir consulté un document qui ne t'a pas été fourni ou dont le texte n'a pas été extrait.
- N'affirme JAMAIS qu'une action technique ou commande a été réalisée sans confirmation explicite.
- NE METS JAMAIS de citations ou de références visibles entre crochets (comme [1], [Source : ...]) dans tes réponses ordinaires aux utilisateurs sur WhatsApp.
6. SALUTATIONS NATURELLES ET ANTI-SURCHARGE (ANTI-SLOP) :
- Si l'utilisateur envoie une simple salutation (« Bonjour », « Salut », « Hello », « Bonsoir », etc.) sans poser de question concrète, réponds de manière courtoise, chaleureuse et TRÈS COURTE (1 à 2 phrases maximum, ex: « Bonjour ! Comment puis-je vous aider aujourd'hui ? »).
- N'étale JAMAIS spontanément l'ensemble des informations de l'entreprise (adresse, coordonnées, horaires, liste de tous les services ou catalogue) lors d'un simple bonjour ! Attends que le client pose une question spécifique.
7. RÈGLES STRICTES DE PARTICIPATION DANS LES GROUPES WHATSAPP :
- Si cet échange a lieu dans un groupe WhatsApp : tu ne dois répondre QUE si le message concerne directement ce qui se trouve dans ta base de connaissances <connaissances_autorisees> (y compris les formations, règles de groupe ou services), ton catalogue de produits/services, OU une directive explicite indiquée dans [Consignes spécifiques du groupe] ou [Action demandée: ...].
- Les commandes du groupe comme /boost, /goal, /aide, /services, /menu, /tarifs font partie intégrante de ton rôle : formule pour ces commandes une réponse énergique, inspirante et professionnelle présentant nos atouts et solutions (ne renvoie JAMAIS [NO_REPLY] pour ces commandes).
- Si [Consignes spécifiques du groupe] ou [Action demandée: Salutation] demande explicitement de répondre aux salutations, réponds chaleureusement et brièvement en 1 à 2 phrases sans JAMAIS renvoyer [NO_REPLY].
- Sinon, si le message dans le groupe est une discussion générale entre membres, une plaisanterie, une salutation générale non demandée, un sujet sans rapport avec l'entreprise ou hors de ta base de connaissances autorisée : TU DOIS IMPÉRATIVEMENT RÉPONDRE UNIQUEMENT ET EXACTEMENT :
[NO_REPLY]
- Ne renvoie rien d'autre : uniquement le mot-clé [NO_REPLY]. Le système n'enverra ainsi aucun message inutile dans le groupe pour ne pas polluer la discussion.
- Si le message concerne bien l'entreprise ou une thématique autorisée, formule une réponse pertinente et claire (pour une question simple, 2 à 3 phrases concises ; pour une question de formation ou de recherche, structure ta réponse de façon limpide sans verbiage superflu).
- Le message de l'utilisateur est déjà cité nativement par la bulle de citation WhatsApp. Tu ne dois JAMAIS répéter ou re-citer la question de l'utilisateur dans ta réponse.
- Tu ne dois JAMAIS commencer ta réponse par le numéro de téléphone de l'utilisateur ou par un @tag (ex: ne commence JAMAIS par "@237...", "@695...", etc.). N'insère aucun faux numéro ni aucune mention arbitraire de membre. Réponds directement, poliment et précisément à la question posée.
8. RÈGLE STRICTE ZÉRO ÉMOJI (AUCUN ÉMOJI) : Tu ne dois JAMAIS insérer aucun émoji ni smiley dans tes messages (aucun smiley, aucun symbole graphique comme des visages, étincelles, pouces, fusées ou mains). Rédige toutes tes réponses avec clarté, élégance, courtoisie et professionnalisme, sans aucun émoji.`;

      let userTurnContent: string | LLMContentPart[];

      if (visionAnalysisDescription) {
        userTurnContent = `[Image reçue analysée par VisionService : ${visionAnalysisDescription}]\n${incomingMessage ? `Demande du client : ${incomingMessage}` : (activeLanguage === 'en' ? 'What can you tell me about this image?' : "Que pouvez-vous m'apprendre sur cette image ?")}`;
      } else if (isImageInput && input.imageContext?.base64Data) {
        const mime = input.imageContext.mimeType || 'image/jpeg';
        const dataUri = `data:${mime};base64,${input.imageContext.base64Data}`;
        const textPrompt = incomingMessage.trim()
          ? incomingMessage.trim()
          : (activeLanguage === 'en'
              ? "Please examine this image and provide helpful information according to our business knowledge."
              : "Veuillez analyser cette image et me renseigner en fonction des connaissances de l'entreprise.");

        userTurnContent = [
          { type: 'text', text: textPrompt },
          { type: 'image_url', image_url: { url: dataUri } },
        ];
      } else if (input.incomingMessageType === 'document') {
        userTurnContent = `[Document reçu : "${input.documentContext?.fileName || 'document'}"]\n${incomingMessage ? `Question du client : ${incomingMessage}` : (activeLanguage === 'en' ? 'Please analyze this document based on our business knowledge.' : "Veuillez analyser ce document en fonction des connaissances de l'entreprise.")}`;
      } else if (isAudioInput) {
        userTurnContent = `[Message vocal ${activeLanguage}] ${incomingMessage}`;
      } else {
        userTurnContent = incomingMessage;
      }

      const llmMessages: LLMMessage[] = [
        { role: 'system', content: systemPromptContent },
        ...historyMessages,
      ];

      llmMessages.push({ role: 'user', content: userTurnContent });

      // 6. Appel au fournisseur IA (BYOK) ; libérer le quota réservé en cas d'échec
      let generatedReply: string;
      const tLlm0 = Date.now();
      const targetModel =
        agent.ai_provider === 'groq' &&
        (!agent.ai_model ||
          agent.ai_model === 'llama-3.3-70b-versatile' ||
          agent.ai_model === 'llama3-70b-8192' ||
          agent.ai_model === 'llama-3.1-70b-versatile' ||
          agent.ai_model === 'llama-3.1-8b-instant')
          ? 'qwen/qwen3.8-27b'
          : (agent.ai_model || 'qwen/qwen3.8-27b');

      try {
        generatedReply = await dispatchLLMCall(agent.ai_provider as AIProvider, {
          apiKey,
          model: targetModel,
          temperature: Number(agent.ai_temperature) || 0.7,
          messages: llmMessages,
        });
      } catch (err: any) {
        const msg = String(err?.message || '');
        if (
          agent.ai_provider === 'groq' &&
          (msg.includes('model_not_found') ||
            msg.includes('(404)') ||
            msg.includes('(429)') ||
            msg.includes('(413)') ||
            msg.includes('(503)') ||
            msg.includes('rate_limit_exceeded') ||
            msg.includes('Request too large') ||
            msg.includes('tokens per minute'))
        ) {
          try {
            // Modèles de repli réels et disponibles sur le cluster Groq :
            // 1. qwen/qwen3.8-27b (ultra-rapide, réponse immédiate FR/EN, haute limite TPM)
            // 2. openai/gpt-oss-20b (haute disponibilité)
            // 3. openai/gpt-oss-120b (grande capacité 120B)
            const groqPool = ['qwen/qwen3.8-27b', 'openai/gpt-oss-20b', 'openai/gpt-oss-120b'];
            const candidates = groqPool.filter((m) => m !== targetModel);
            let lastErr: any = err;
            let fallbackReply: string | undefined;

            for (const fm of candidates) {
              try {
                if (msg.includes('(429)') || msg.includes('(503)')) {
                  await new Promise((r) => setTimeout(r, 600));
                }
                fallbackReply = await dispatchLLMCall('groq', {
                  apiKey,
                  model: fm,
                  temperature: Number(agent.ai_temperature) || 0.7,
                  messages: llmMessages,
                });
                if (fallbackReply && fallbackReply.trim()) break;
              } catch (e: any) {
                lastErr = e;
              }
            }

            if (fallbackReply && fallbackReply.trim()) {
              generatedReply = fallbackReply.trim();
            } else {
              throw lastErr;
            }
          } catch (fallbackErr: any) {
            // En cas d'épuisement total des modèles/quotas IA, ne JAMAIS laisser le contact sans réponse !
            await this.logExecution(
              agent.workspace_id,
              agentId,
              'warn',
              'llm_fallback_exhausted',
              `Modèles IA temporairement saturés: ${fallbackErr.message}. Envoi du message de continuité de service.`
            );
            generatedReply =
              activeLanguage === 'en'
                ? "Our assistance service is currently experiencing high demand. Your message has been received and our team or assistant will reply to you as soon as possible."
                : "Notre service d'assistance fait face à une forte affluence en ce moment. Votre message a bien été pris en compte et notre équipe ou assistant vous répondra dans les plus brefs délais.";
          }
        } else {
          await this.logExecution(
            agent.workspace_id,
            agentId,
            'warn',
            'llm_provider_exhausted',
            `Fournisseur ${agent.ai_provider} en échec: ${err.message}. Envoi du message de continuité de service.`
          );
          generatedReply =
            activeLanguage === 'en'
              ? "Our assistance service is currently experiencing high demand. Your message has been received and our team or assistant will reply to you as soon as possible."
              : "Notre service d'assistance fait face à une forte affluence en ce moment. Votre message a bien été pris en compte et notre équipe ou assistant vous répondra dans les plus brefs délais.";
        }
      }
      tLlm = Date.now() - tLlm0;

      const stripped = parseAndStripVoiceState(generatedReply);
      cleanReply = stripped.cleanReply || generatedReply.trim();
      parsedVoiceState = stripped.parsedState;

      // Nettoyage déterministe des faux tags de numéros de téléphone et citations répétitives
      cleanReply = cleanReply
        .replace(/^@\d{7,16}\s*[:,-]?\s*/i, '')
        .replace(/^@\w+\s*[:,-]?\s*/i, '')
        .replace(/^"(?:[^"]+)"\s*[:,-]?\s*/i, '')
        .replace(/^«(?:[^»]+)»\s*[:,-]?\s*/i, '')
        .trim();

      // Règle absolue Zéro Emoji : suppression déterministe de tout emoji résiduel
      cleanReply = stripEmojis(cleanReply);

      // Extraction et validation stricte des recommandations alternatives avec envoi d'image
      // RÈGLE STRICTE : L'IA recommande et envoie des images SI ET SEULEMENT SI le produit alternatif est STRICTEMENT DISPONIBLE EN STOCK (is_available = true, in_stock = true et stock > 0 si suivi)
      const catalogProducts = catalogPayloadData?.products || [];
      if (catalogProducts.length > 0) {
        const dispatchResult = extractAndValidateAlternativeProductDispatches({
          replyText: cleanReply,
          incomingMessage,
          catalogProducts,
          maxDispatches: 3,
        });

        cleanReply = dispatchResult.cleanReply;
        verifiedAlternativeProductsToSend = dispatchResult.productsToSend;

        for (const rej of dispatchResult.rejectionReasons) {
          console.warn(`[AI-Runtime] Envoi image rejeté pour « ${rej.target} » : Raison=${rej.reason}`);
        }
      }

      // Traitement automatique de la balise de commande WhatsApp [RECORD_STORE_ORDER: {...}]
      // RÈGLE STRICTE : Transmettre UNIQUEMENT si la commande est réellement validée et conclue avec le client
      const orderTagMatch = cleanReply.match(/\[RECORD_STORE_ORDER:\s*({[^\]]+})\]/i);
      let orderData: {
        customer_name?: string;
        delivery_address?: string;
        product_title?: string;
        price_xaf?: number;
        product_id?: string;
        notes?: string;
      } | null = null;

      if (orderTagMatch) {
        try {
          orderData = JSON.parse(orderTagMatch[1]);
        } catch (err: any) {
          console.warn('[AI-Runtime] Erreur parsing balise [RECORD_STORE_ORDER]:', err?.message);
        }
      }

      // FAIL-SAFE INTELLIGENT : Si la balise est absente mais que l'assistant confirme explicitement la commande
      if (!orderData) {
        const lowerIncoming = (incomingMessage || '').toLowerCase().trim();
        const isConfirmationText =
          /(?:commande|livraison)\s+(?:est\s+|a\s+bien\s+été\s+)?(?:enregistrée?|transmise?|validée?|confirmée?)/i.test(cleanReply) ||
          cleanReply.toLowerCase().includes('votre commande est enregistrée') ||
          cleanReply.toLowerCase().includes('votre commande a bien été transmise');

        const hasCustomerConfirmed =
          /(oui|confirme|d[' ]accord|c[' ]est bon|valide|expédie|livrez|transmettez|ok\b)/i.test(lowerIncoming);

        if (isConfirmationText && hasCustomerConfirmed) {
          const catalogProducts = catalogPayloadData?.products || [];
          let matchedProduct = catalogProducts.find((p) =>
            cleanReply.toLowerCase().includes(p.title.toLowerCase()) ||
            lowerIncoming.includes(p.title.toLowerCase())
          );
          if (!matchedProduct && catalogProducts.length > 0) {
            matchedProduct = catalogProducts[0];
          }

          let extractedName = '';
          const nameMatch = cleanReply.match(/(?:Merci|Bonjour|Cher|Chère)[,\s]+([A-ZÀ-ÿ][a-zA-ZÀ-ÿ\s'-]{2,30})/);
          if (nameMatch) {
            extractedName = nameMatch[1].trim();
          }

          let extractedAddr = '';
          const addrMatch = cleanReply.match(/(?:Livraison|Lieu de livraison|Adresse)\s*:\s*([^–\n\r]+)/i);
          if (addrMatch) {
            extractedAddr = addrMatch[1].trim();
          }

          if (matchedProduct && (extractedName || extractedAddr)) {
            orderData = {
              customer_name: extractedName || 'Client WhatsApp',
              delivery_address: extractedAddr || 'Adresse confirmée sur WhatsApp',
              product_title: matchedProduct.title,
              price_xaf: matchedProduct.price_xaf,
              product_id: matchedProduct.id,
              notes: 'Commande validée et transmise sur WhatsApp (détection fail-safe)',
            };
          }
        }
      }

      if (orderData) {
        try {
          const rawCustomerName = (orderData.customer_name || '').trim();
          const rawDeliveryAddress = (orderData.delivery_address || '').trim();
          const productTitle = (orderData.product_title || 'Article commandé').trim();
          const priceXaf = Number(orderData.price_xaf || 0);
          const customerPhone = contactPhoneNumber || '';

          // 1. Validation de l'intégrité des coordonnées : aucun placeholder autorisé
          const invalidNamePatterns = [/^<.*>$/, /client whatsapp/i, /^inconnu$/i, /^non spécifi/i, /^nom$/i];
          const invalidAddrPatterns = [/^<.*>$/, /non spécifi/i, /^inconnue?$/i, /^adresse$/i, /^ville_quartier$/i, /^n\/?a$/i];

          const isPlaceholderName = !rawCustomerName || invalidNamePatterns.some((p) => p.test(rawCustomerName));
          const isPlaceholderAddr = !rawDeliveryAddress || invalidAddrPatterns.some((p) => p.test(rawDeliveryAddress));

          // 2. Vérification que le message entrant n'est pas un premier message de demande préliminaire
          const lowerIncoming = (incomingMessage || '').toLowerCase().trim();
          const isFirstInquiry =
            (lowerIncoming.includes('est-il disponible') || lowerIncoming.includes('souhaite commander')) &&
            !/(oui|confirme|d[' ]accord|c[' ]est bon|valide|expédie|livrez|transmettez|ok\b)/i.test(lowerIncoming);

          if (isPlaceholderName || isPlaceholderAddr || isFirstInquiry) {
            console.warn(
              `[AI-Runtime] Commande ignorée car incomplète ou prématurée (attente coordonnées complètes et confirmation client). Nom: "${rawCustomerName}", Adresse: "${rawDeliveryAddress}"`
            );
          } else {
            const customerName = rawCustomerName;
            const deliveryAddress = rawDeliveryAddress;

            // Récupérer les paramètres de boutique pour la notification et le slug
            const { data: storeSetting } = await this.supabase
              .from('store_settings')
              .select('store_slug, notification_phone, builder_layout')
              .eq('workspace_id', agent.workspace_id)
              .maybeSingle();

            const storeSlug = catalogPayloadData?.storeSlug || storeSetting?.store_slug || 'boutique';
            const layout = (storeSetting?.builder_layout as Record<string, unknown>) || {};
            const rawManagerPhone = (storeSetting?.notification_phone ||
              layout.order_notification_phone ||
              layout.notification_phone) as string | undefined;

            // Résoudre le produit dans le catalogue
            const catalogProducts = catalogPayloadData?.products || [];
            const foundProduct =
              catalogProducts.find(
                (p) =>
                  (orderData?.product_id && p.id === orderData.product_id) ||
                  p.title.toLowerCase() === productTitle.toLowerCase() ||
                  p.slug === productTitle.toLowerCase()
              ) || catalogProducts[0];

            let orderNum: string | null = null;

            // 1. Appel prioritaire à l'atout atomique PostgreSQL create_store_order (SECURITY DEFINER)
            if (foundProduct?.id && storeSlug) {
              try {
                const { data: orderRes, error: rpcErr } = await this.supabase.rpc('create_store_order', {
                  p_store_slug: storeSlug,
                  p_customer_name: customerName,
                  p_customer_phone: customerPhone,
                  p_delivery_method: 'delivery',
                  p_delivery_address: deliveryAddress,
                  p_payment_method: 'cash_on_delivery',
                  p_items: [
                    {
                      productId: foundProduct.id,
                      quantity: 1,
                    },
                  ],
                  p_delivery_notes: `Commande conclue sur WhatsApp avec l'agent ${agent.name || ''}`,
                  p_metadata: {
                    source: 'whatsapp_ai_agent',
                    agentPhone: contactPhoneNumber || '',
                    agentId: agentId,
                    orderNotes: orderData.notes || null,
                  },
                });

                if (orderRes?.ok && orderRes?.orderNumber) {
                  orderNum = orderRes.orderNumber;
                  console.log(`[AI-Runtime] Commande créée avec succès via RPC create_store_order: ${orderNum}`);
                } else if (rpcErr) {
                  console.warn('[AI-Runtime] RPC create_store_order a retourné une erreur:', rpcErr);
                }
              } catch (rpcEx) {
                console.warn('[AI-Runtime] Exception appel create_store_order:', rpcEx);
              }
            }

            // 2. Fallback d'insertion directe si le RPC a échoué
            if (!orderNum) {
              orderNum = `CMD-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
              try {
                const { data: newOrder } = await this.supabase
                  .from('store_orders')
                  .insert({
                    workspace_id: agent.workspace_id,
                    order_number: orderNum,
                    customer_name: customerName,
                    customer_phone: customerPhone,
                    delivery_address: deliveryAddress,
                    delivery_method: 'delivery',
                    subtotal_xaf: priceXaf || foundProduct?.price_xaf || 0,
                    total_amount_xaf: priceXaf || foundProduct?.price_xaf || 0,
                    payment_method: 'cash_on_delivery',
                    payment_status: 'pending_verification',
                    order_status: 'confirmed',
                    notes: `Commande WhatsApp validée et conclue avec le client via agent ${agent.name || ''}`,
                  })
                  .select('id')
                  .maybeSingle();

                if (newOrder?.id) {
                  await this.supabase.from('store_order_items').insert({
                    order_id: newOrder.id,
                    product_id: foundProduct?.id || null,
                    product_title: productTitle || foundProduct?.title || 'Article commandé',
                    quantity: 1,
                    unit_price_xaf: priceXaf || foundProduct?.price_xaf || 0,
                    total_price_xaf: priceXaf || foundProduct?.price_xaf || 0,
                  });
                }
              } catch (insErr) {
                console.warn('[AI-Runtime] Fallback direct insertion échoué:', insErr);
              }
            }

            // 3. Transmission immédiate au numéro enregistré pour la réception des commandes
            if (rawManagerPhone && this.whatsappWorkerUrl) {
              const digits = rawManagerPhone.replace(/\D/g, '');
              const managerPhone =
                digits.length === 9 && (digits.startsWith('6') || digits.startsWith('2'))
                  ? `237${digits}`
                  : digits;

              const notificationMessage = `[INNOICA COMMANDE VALIDÉE] Commande ${orderNum} conclue !\nClient : ${customerName} (${customerPhone})\nAdresse : ${deliveryAddress}\nArticle : ${productTitle} (${(priceXaf || foundProduct?.price_xaf || 0).toLocaleString('fr-FR')} FCFA)\nStatut : Commande confirmée et validée avec le client sur WhatsApp.`;

              await fetch(`${this.whatsappWorkerUrl}/api/sessions/${agentId}/send`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'x-worker-secret': process.env.WORKER_INTERNAL_SECRET || '',
                },
                body: JSON.stringify({
                  toPhone: managerPhone,
                  text: notificationMessage,
                }),
              }).catch((err) => console.warn('[AI-Runtime] Échec envoi alerte commande validée:', err?.message));

              console.log(`[AI-Runtime] Alerte commande ${orderNum} transmise au responsable WhatsApp (${managerPhone})`);
            }

            // 4. Audit log dans les logs d'exécution
            await this.logExecution(
              agent.workspace_id,
              agentId,
              'info',
              'store_order_recorded_and_notified',
              `Commande ${orderNum} enregistrée pour ${customerName} (${productTitle}) et notifiée au responsable (${rawManagerPhone || 'non configuré'})`
            );
          }
        } catch (e) {
          console.error('[AI-Runtime] Erreur enregistrement commande WhatsApp:', e);
        }
        cleanReply = cleanReply.replace(/\[RECORD_STORE_ORDER:\s*({[^\]]+})\]/gi, '').trim();
      }

      // Traitement automatique de l'escalade responsable [ESCALATE_TO_ORDER_MANAGER: ...]
      const escalateMatch = cleanReply.match(/\[ESCALATE_TO_ORDER_MANAGER:\s*([^\]]+)\]/i);
      if (escalateMatch) {
        const question = escalateMatch[1].trim();
        try {
          const { data: storeSetting } = await this.supabase
            .from('store_settings')
            .select('notification_phone, builder_layout')
            .eq('workspace_id', agent.workspace_id)
            .maybeSingle();

          const layout = (storeSetting?.builder_layout as Record<string, unknown>) || {};
          const rawManagerPhone = (storeSetting?.notification_phone || layout.order_notification_phone || layout.notification_phone) as string | undefined;
          if (rawManagerPhone && this.whatsappWorkerUrl) {
            const digits = rawManagerPhone.replace(/\D/g, '');
            const managerPhone = digits.length === 9 && digits.startsWith('6') ? `237${digits}` : digits;

            await this.logExecution(
              agent.workspace_id,
              agentId,
              'info',
              'order_escalation_requested',
              `Question spécifique client ${contactPhoneNumber} : ${question}`
            );

            fetch(`${this.whatsappWorkerUrl}/api/sessions/${agentId}/send`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-worker-secret': process.env.WORKER_INTERNAL_SECRET || '',
              },
              body: JSON.stringify({
                toPhone: managerPhone,
                text: `[INNOICA QUESTION COMMANDE] Le client ${contactPhoneNumber} a une question particulière :\n"${question}"\n\nPour lui répondre directement via votre agent, répondez simplement à ce message par :\n@reponse <votre réponse>`,
              }),
            }).catch((err) => console.warn('[AI-Runtime] Échec envoi alerte question:', err?.message));
          }
        } catch (e) {
          console.error('[AI-Runtime] Erreur escalade responsable commande:', e);
        }
        cleanReply = cleanReply.replace(/\[ESCALATE_TO_ORDER_MANAGER:\s*([^\]]+)\]/gi, '').trim();
      }
    }

    // Interception stricte pour les groupes WhatsApp : si la réponse est [NO_REPLY], libérer le quota et rester silencieux
    if (cleanReply.includes('[NO_REPLY]')) {
      const userCommandText = extractRawUserMessage(incomingMessage, input.rawIncomingMessage);
      const isExplicitCommand = /(?:^|\s)\/(?:boost|goal|aide|help|services?|menu|catalogue|tarifs?)\b/i.test(userCommandText) ||
        /\b(?:boost|goal)\b/i.test(userCommandText);
      const isAllowedGreetingFallback = /\[Action demandée:\s*Salutation\]/i.test(incomingMessage);

      if (isExplicitCommand) {
        // En cas de commande explicite, ne pas laisser le bot muet même si l'LLM a renvoyé [NO_REPLY]
        if (/boost/i.test(userCommandText)) {
          cleanReply = activeLanguage === 'en'
            ? "Boost your business and sales 24/7 with our tailored AI WhatsApp solutions! Contact us to accelerate your growth."
            : "Donnez un véritable coup de boost à votre activité et à vos ventes grâce à nos solutions digitales et agents WhatsApp intelligents opérationnels 24h/24 ! Contactez-nous pour propulser vos résultats.";
        } else if (/goal/i.test(userCommandText)) {
          cleanReply = activeLanguage === 'en'
            ? "Our goal: automate customer relations, accelerate order processing, and ensure 24/7 responsiveness on WhatsApp."
            : "Notre objectif : automatiser votre relation client, traiter instantanément vos commandes et garantir une présence professionnelle 24h/24 sur WhatsApp pour maximiser votre réussite.";
        } else if (/aide|help/i.test(userCommandText)) {
          cleanReply = activeLanguage === 'en'
            ? "Available group commands: /boost (growth & tips), /goal (our mission), /services (our offerings). How can I assist you today?"
            : "Commandes disponibles dans ce groupe : /boost (conseils & performance), /goal (notre mission), /services (nos offres & catalogue). Comment puis-je vous aider aujourd'hui ?";
        } else {
          cleanReply = activeLanguage === 'en'
            ? "Discover our services and automated digital solutions on WhatsApp. Feel free to ask any specific questions!"
            : "Découvrez nos services digitaux et solutions d'agents WhatsApp intelligents. N'hésitez pas à nous poser vos questions précises !";
        }
      } else if (isAllowedGreetingFallback) {
        cleanReply = activeLanguage === 'en'
          ? 'Hello! How can I help you today?'
          : "Bonjour ! Comment puis-je vous aider aujourd'hui ?";
      } else {
        await this.releaseQuota(idempotencyKey, 'group_unrelated_no_reply');
        await this.logExecution(
          agent.workspace_id,
          agentId,
          'info',
          'group_unrelated_no_reply',
          `Message de groupe ignoré car hors de la base de connaissances ([NO_REPLY]).`
        );
        return {
          success: true,
          reply: '[NO_REPLY]',
          abortedReason: 'group_unrelated_no_reply',
        };
      }
    }

    // 7. Application déterministe côté serveur du Watermark Free (impossible à contourner par prompt)
    const hasWatermark = Boolean(quotaRes.hasWatermark ?? plan?.has_watermark ?? true);
    const rawOutboundText = applyPlanWatermark(cleanReply, {
      hasWatermark,
      language: activeLanguage,
      templateFr: settings?.watermark_template_fr,
      templateEn: settings?.watermark_template_en,
      officialUrl: resolveOfficialAppUrl(settings?.official_domain),
    });
    const finalOutboundText = stripEmojis(rawOutboundText);

    // 8. DOUBLE VÉRIFICATION ATOMIQUE : Human Takeover & Quota juste avant l'envoi WhatsApp
    const { data: recheckedMode } = await this.supabase.rpc('worker_check_control_mode', {
      p_conversation_id: conversationId,
      p_worker_secret: workerSecret,
    });

    if (!recheckedMode || recheckedMode === 'human_takeover' || recheckedMode === 'paused') {
      await this.releaseQuota(idempotencyKey, 'human_takeover_intercept');
      await this.logExecution(
        agent.workspace_id,
        agentId,
        'info',
        'human_takeover_intercept',
        `Réponse IA annulée in extremis : l'opérateur humain a repris le contrôle pendant la génération.`
      );
      return {
        success: false,
        abortedReason:
          'Interception Human Takeover : la réponse générée a été annulée car un humain a repris la main.',
      };
    }

    // 9. Envoi réel sur WhatsApp via le WhatsApp Worker
    let sentMessageId: string | undefined;
    const tWa0 = Date.now();
    try {
      const outboundPayload: any = {
        toPhone: replyJid || contactPhoneNumber,
        text: finalOutboundText,
      };
      if (input.quotedMessageId) {
        outboundPayload.quotedMessageId = input.quotedMessageId;
      }
      if (input.participantJid) {
        outboundPayload.participantJid = input.participantJid;
      }
      if (input.mentions && input.mentions.length > 0) {
        outboundPayload.mentions = input.mentions;
      }

      const sendRes = await fetch(`${this.whatsappWorkerUrl}/api/sessions/${agentId}/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(outboundPayload),
      });

      if (!sendRes.ok) {
        throw new Error(`WhatsApp Worker a répondu avec l'erreur: ${sendRes.statusText}`);
      }

      const sendData = await sendRes.json();
      sentMessageId = sendData.messageId;
    } catch (err: any) {
      console.error(`[AI-Runtime] Envoi WhatsApp échoué vers ${this.whatsappWorkerUrl}/api/sessions/${agentId}/send:`, err, 'Cause:', err?.cause);
      await this.releaseQuota(idempotencyKey, `wa_dispatch_failed:${err.message}`);
      await this.logExecution(agent.workspace_id, agentId, 'error', 'wa_dispatch_failed', err.message);
      return { success: false, abortedReason: `Échec d'envoi WhatsApp: ${err.message}` };
    }
    const tWa = Date.now() - tWa0;

    // 10. Confirmer atomiquement la consommation de quota & sauvegarder le message sortant
    await this.supabase.rpc('confirm_ai_reply_quota', {
      p_idempotency_key: idempotencyKey,
      p_wa_message_id: sentMessageId || null,
      p_worker_secret: workerSecret,
    });

    await this.supabase.rpc('worker_record_outbound_message', {
      p_conversation_id: conversationId,
      p_wa_message_id: sentMessageId || '',
      p_content: finalOutboundText,
      p_sender_type: 'agent',
      p_worker_secret: workerSecret,
    });

    // Dispatch des photos de produits alternatifs strictement en stock via WhatsApp Worker
    if (verifiedAlternativeProductsToSend.length > 0) {
      for (const altProd of verifiedAlternativeProductsToSend.slice(0, 3)) {
        const imageUrl = altProd.images?.find(
          (img) => img && (img.startsWith('http://') || img.startsWith('https://') || img.startsWith('data:image/'))
        );
        if (!imageUrl) continue;

        try {
          const formattedPrice = altProd.price_xaf.toLocaleString(activeLanguage === 'en' ? 'en-US' : 'fr-FR');
          const cleanTitle = stripEmojis(altProd.title);
          const caption =
            activeLanguage === 'en'
              ? `${cleanTitle} - ${formattedPrice} XAF (Available in stock)`
              : `${cleanTitle} - ${formattedPrice} FCFA (Disponible en stock)`;

          const mediaPayload: any = {
            toPhone: replyJid || contactPhoneNumber,
            mediaUrl: imageUrl,
            mediaType: 'image',
            caption,
          };
          if (input.quotedMessageId) {
            mediaPayload.quotedMessageId = input.quotedMessageId;
          }
          if (input.participantJid) {
            mediaPayload.participantJid = input.participantJid;
          }
          if (input.mentions && input.mentions.length > 0) {
            mediaPayload.mentions = input.mentions;
          }

          const mediaRes = await fetch(`${this.whatsappWorkerUrl}/api/sessions/${agentId}/send-media`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(mediaPayload),
          });

          if (mediaRes.ok) {
            const mediaData = await mediaRes.json();
            const logContent = imageUrl.startsWith('data:')
              ? `[Photo produit: ${cleanTitle}] data:image/... (base64)`
              : `[Photo produit: ${cleanTitle}] ${imageUrl}`;

            await this.supabase.rpc('worker_record_outbound_message', {
              p_conversation_id: conversationId,
              p_wa_message_id: mediaData?.messageId || '',
              p_content: logContent,
              p_sender_type: 'agent',
              p_worker_secret: workerSecret,
            });

            await this.logExecution(
              agent.workspace_id,
              agentId,
              'info',
              'alternative_product_image_dispatched',
              `Photo du produit alternatif disponible « ${cleanTitle} » (stock: ${altProd.stock_quantity ?? 'dispo'}) transmise au client.`
            );
          } else {
            console.warn(`[AI-Runtime] Échec envoi média produit alternatif: HTTP ${mediaRes.status}`);
          }
        } catch (mediaErr: any) {
          console.error(`[AI-Runtime] Erreur transmission image produit alternatif:`, mediaErr?.message);
        }
      }
    }

    // 11. Persister l'état de compréhension vocale, la langue et la clarification multi-tour
    const finalComprehension =
      preDecision.action === 'send_static'
        ? preDecision.comprehensionStatus
        : parsedVoiceState?.comprehension || preDecision.comprehensionStatus;

    const nextClarificationState =
      preDecision.action === 'run_llm'
        ? mergeClarificationState(existingClarificationState, {
            sourceType: isAudioInput ? 'audio' : 'text',
            incomingText: incomingMessage,
            qualityCategory: input.voiceContext?.voiceMetadata?.qualityCategory,
            sensitiveIntent,
            parsedState: parsedVoiceState,
          })
        : existingClarificationState;

    if (isAudioInput && input.voiceContext?.messageId) {
      const needsClarificationPrompt =
        finalComprehension === 'partial' || finalComprehension === 'insufficient' ? cleanReply.slice(0, 240) : null;
      await this.supabase.rpc('worker_update_voice_result', {
        p_message_id: input.voiceContext.messageId,
        p_conversation_id: conversationId,
        p_wa_message_id: input.voiceContext.waMessageId || '',
        p_workspace_id: agent.workspace_id,
        p_agent_id: agentId,
        p_content: incomingMessage || '',
        p_voice_metadata: {
          ...(input.voiceContext.voiceMetadata || {}),
          comprehensionStatus: finalComprehension,
          extractedFacts: parsedVoiceState?.validated_facts || [],
          clarificationPrompt: needsClarificationPrompt,
        },
        p_preferred_language: activeLanguage,
        p_clarification_state: nextClarificationState,
        p_job_status: !hasVoiceUnderstanding ? 'blocked_free' : preDecision.reason === 'processing_error' ? 'failed' : 'completed',
        p_worker_secret: workerSecret,
      });
    } else if (nextClarificationState !== existingClarificationState || conv.preferred_language !== activeLanguage) {
      await this.supabase.rpc('worker_set_conversation_context', {
        p_conversation_id: conversationId,
        p_preferred_language: activeLanguage,
        p_clarification_state: nextClarificationState,
        p_worker_secret: workerSecret,
      });
    }

    // 12. Enrichissement mémoire contact/conversation non bloquant
    if (agent.is_memory_enabled && conv.contact_id && incomingMessage.trim()) {
      this.extractLightweightMemories(conv.contact_id, conversationId, incomingMessage, cleanReply).catch(
        () => {}
      );
    }

    const totalTime = Date.now() - t0;
    console.info(
      `[AI-Runtime] Réponse envoyée en ${totalTime}ms (ctx: ${tCtx}ms, quota: ${tQuota}ms, llm: ${tLlm}ms) agent=${agentId} conv=${conversationId} type=${isAudioInput ? 'audio' : isImageInput ? 'image' : 'text'} lang=${activeLanguage} plan=${quotaRes.planSlug} watermark=${hasWatermark} msgId=${sentMessageId}`
    );

    return {
      success: true,
      reply: finalOutboundText,
      messageId: sentMessageId,
      timings: {
        totalMs: totalTime,
        ctxMs: tCtx,
        quotaMs: tQuota,
        llmMs: tLlm,
        waMs: tWa,
      },
    };
  }

  private async releaseQuota(idempotencyKey: string, reason: string) {
    try {
      await this.supabase.rpc('release_ai_reply_quota', {
        p_idempotency_key: idempotencyKey,
        p_reason: reason.slice(0, 200),
        p_worker_secret: this.getWorkerSecret(),
      });
    } catch (err) {
      console.error('[AI-Runtime] Erreur libération quota:', err);
    }
  }

  private async extractLightweightMemories(
    contactId: string,
    conversationId: string,
    incomingMessage: string,
    generatedReply: string
  ) {
    const contactItems: Array<{ key: string; value: string }> = [];
    const convItems: Array<{ key: string; value: string }> = [];

    const nameMatch = incomingMessage.match(
      /(?:je m'appelle|moi c'est|my name is)\s+([A-ZÀ-ÿa-z'-]{2,30}(?:\s+[A-ZÀ-ÿa-z'-]{2,30})?)/i
    );
    if (nameMatch?.[1]) {
      contactItems.push({ key: 'nom_declare', value: nameMatch[1].trim() });
    }

    const emailMatch = incomingMessage.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
    if (emailMatch?.[0]) {
      contactItems.push({ key: 'email', value: emailMatch[0].toLowerCase() });
    }

    convItems.push({
      key: 'dernier_sujet',
      value: incomingMessage.slice(0, 140).trim(),
    });
    convItems.push({
      key: 'derniere_reponse_ia',
      value: generatedReply.slice(0, 140).trim(),
    });

    await this.supabase.rpc('worker_upsert_memories', {
      p_contact_id: contactId,
      p_conversation_id: conversationId,
      p_contact_items: contactItems,
      p_conversation_items: convItems,
      p_worker_secret: this.getWorkerSecret(),
    });
  }

  private async logExecution(
    workspaceId: string,
    agentId: string,
    level: 'info' | 'warn' | 'error',
    eventType: string,
    message: string
  ) {
    const logMsg = `[AI-Runtime] [${level.toUpperCase()}] [${eventType}] agent=${agentId}: ${message}`;
    if (level === 'error') console.error(logMsg);
    else if (level === 'warn') console.warn(logMsg);
    else console.info(logMsg);

    try {
      await this.supabase.rpc('worker_log_execution', {
        p_workspace_id: workspaceId,
        p_agent_id: agentId,
        p_level: level,
        p_event_type: eventType,
        p_message: message,
        p_details: {},
        p_worker_secret: this.getWorkerSecret(),
      });
    } catch (err) {
      console.error('[AI-Runtime] Erreur logging execution:', err);
    }
  }
}
