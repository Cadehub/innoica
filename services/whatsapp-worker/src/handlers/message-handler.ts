// ====================================================================
// INNOICA WhatsApp Agents v2.0 — Message Handler
// Traitement des messages entrants, déduplication et contrôle d'état
// ====================================================================

import { proto } from '@whiskeysockets/baileys';
import { createWorkerSupabaseClient } from '@innoica/database';
import {
  normalizePhoneNumberForBaileys,
  type VoiceMessageMetadata,
  type ImageMessageMetadata,
} from '@innoica/shared';
import {
  DocumentService,
  MAX_DOCUMENT_BYTES,
} from '@innoica/shared/server';
import {
  extractAudioDescriptor,
  inspectAudioMagicBytes,
  MAX_VOICE_BYTES,
  requestSpeechTranscription,
  unwrapProtoMessage,
  validateAudioMetadataBeforeDownload,
} from './audio-handler.js';
import {
  extractImageDescriptor,
  inspectImageMagicBytes,
  MAX_IMAGE_BYTES,
  validateImageMetadataBeforeDownload,
  type IncomingImageDescriptor,
} from './image-handler.js';

export type MediaDownloader = (agentId: string, msg: proto.IWebMessageInfo) => Promise<Buffer>;

export interface MessageHandlerOptions {
  speechWorkerEndpoint?: string;
  mediaDownloader?: MediaDownloader;
  presenceSender?: (agentId: string, toJid: string, presence: 'composing' | 'paused' | 'recording') => Promise<void>;
  messageDeleter?: (agentId: string, toJid: string, messageKey: proto.IMessageKey) => Promise<boolean>;
  messageSender?: (
    agentId: string,
    toPhone: string,
    text: string,
    options?: { quotedMessageId?: string; participant?: string; mentions?: string[] }
  ) => Promise<{ messageId: string }>;
  groupParticipantManager?: (agentId: string, groupJid: string, participants: string[], action: 'add' | 'remove' | 'promote' | 'demote') => Promise<any>;
  groupMetadataFetcher?: (agentId: string, groupJid: string) => Promise<any>;
  botIdentityFetcher?: (agentId: string) => { phoneNumber?: string; jid?: string; lid?: string };
  pnResolver?: (agentId: string, jidOrLid: string) => Promise<string | undefined>;
}

export class WhatsAppMessageHandler {
  private supabase = createWorkerSupabaseClient();
  private aiRuntimeEndpoint: string;
  private speechWorkerEndpoint: string;
  private mediaDownloader?: MediaDownloader;
  private presenceSender?: (agentId: string, toJid: string, presence: 'composing' | 'paused' | 'recording') => Promise<void>;
  private messageDeleter?: (agentId: string, toJid: string, messageKey: proto.IMessageKey) => Promise<boolean>;
  private messageSender?: (
    agentId: string,
    toPhone: string,
    text: string,
    options?: { quotedMessageId?: string; participant?: string; mentions?: string[] }
  ) => Promise<{ messageId: string }>;
  private groupParticipantManager?: (agentId: string, groupJid: string, participants: string[], action: 'add' | 'remove' | 'promote' | 'demote') => Promise<any>;
  private groupMetadataFetcher?: (agentId: string, groupJid: string) => Promise<any>;
  private botIdentityFetcher?: (agentId: string) => { phoneNumber?: string; jid?: string; lid?: string };
  private pnResolver?: (agentId: string, jidOrLid: string) => Promise<string | undefined>;
  private documentService = new DocumentService();
  private lastGroupSpontaneousReplyTime = new Map<string, number>();

  constructor(
    aiRuntimeEndpoint = process.env.AI_RUNTIME_URL || 'http://localhost:4002',
    options?: MessageHandlerOptions
  ) {
    this.aiRuntimeEndpoint = aiRuntimeEndpoint;
    this.speechWorkerEndpoint =
      options?.speechWorkerEndpoint || process.env.SPEECH_WORKER_URL || 'http://localhost:4004';
    this.mediaDownloader = options?.mediaDownloader;
    this.presenceSender = options?.presenceSender;
    this.messageDeleter = options?.messageDeleter;
    this.messageSender = options?.messageSender;
    this.groupParticipantManager = options?.groupParticipantManager;
    this.groupMetadataFetcher = options?.groupMetadataFetcher;
    this.botIdentityFetcher = options?.botIdentityFetcher;
    this.pnResolver = options?.pnResolver;
  }

  private async checkAndRecoverControlMode(
    conversationId: string,
    currentMode: 'ai_active' | 'human_takeover' | 'paused',
    textContent: string
  ): Promise<'ai_active' | 'human_takeover' | 'paused'> {
    if (currentMode !== 'human_takeover') {
      return currentMode;
    }

    const hasIntent = /^(bonjour|bonsoir|salut|hello|hi|hey|coucou|yo|commander|commande|achat|acheter|prix|tarif|combien|dispo|disponible|stock|catalogue|menu|infos?|aide|svp|merci|https?:\/\/|www\.)/i.test(
      (textContent || '').trim()
    );

    let isInactive = false;
    try {
      const { data: conv } = await this.supabase
        .from('conversations')
        .select('last_message_at, updated_at')
        .eq('id', conversationId)
        .single();

      if (conv) {
        const lastActivity = conv.last_message_at || conv.updated_at;
        if (lastActivity) {
          const diffMs = Date.now() - new Date(lastActivity).getTime();
          if (diffMs > 15 * 60 * 1000) {
            isInactive = true;
          }
        } else {
          isInactive = true;
        }
      }
    } catch (err: any) {
      console.warn(`[Message-Handler] Erreur vérification inactivité human_takeover: ${err?.message}`);
    }

    if (hasIntent || isInactive) {
      console.info(
        `[Message-Handler] Auto-récupération du mode IA pour conversation ${conversationId} (hasIntent=${hasIntent}, isInactive=${isInactive}). Reprise active.`
      );
      try {
        await this.supabase
          .from('conversations')
          .update({
            control_mode: 'ai_active',
            updated_at: new Date().toISOString(),
          })
          .eq('id', conversationId);
      } catch (err: any) {
        console.error(`[Message-Handler] Échec update control_mode -> ai_active: ${err?.message}`);
      }
      return 'ai_active';
    }

    return currentMode;
  }

  private extractMessageText(message: proto.IMessage | null | undefined): string {
    const unwrapped = unwrapProtoMessage(message);
    if (!unwrapped) return '';

    return (
      unwrapped.conversation ||
      unwrapped.extendedTextMessage?.text ||
      unwrapped.videoMessage?.caption ||
      unwrapped.documentMessage?.caption ||
      unwrapped.buttonsResponseMessage?.selectedDisplayText ||
      unwrapped.listResponseMessage?.title ||
      unwrapped.templateButtonReplyMessage?.selectedDisplayText ||
      ''
    );
  }

  private async logExecutionError(
    agentId: string,
    workspaceId: string | undefined,
    eventType: string,
    message: string,
    details: Record<string, unknown> = {}
  ): Promise<void> {
    try {
      await this.supabase.rpc('worker_log_execution', {
        p_workspace_id: workspaceId || null,
        p_agent_id: agentId,
        p_level: 'error',
        p_event_type: eventType,
        p_message: message,
        p_details: details,
        p_worker_secret: process.env.WORKER_INTERNAL_SECRET || null,
      });
    } catch (logErr) {
      console.error('[Message-Handler] Échec du logging execution_logs:', logErr);
    }
  }

  private async dispatchToAiRuntime(payload: Record<string, unknown>, workspaceId?: string): Promise<void> {
    const agentId = String(payload.agentId || '');
    try {
      const response = await fetch(`${this.aiRuntimeEndpoint}/api/generate-response`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(45000),
      });

      if (!response.ok) {
        const errorMsg = `AI Runtime HTTP ${response.status}: ${response.statusText}`;
        console.error(`[Message-Handler] ${errorMsg}`);
        await this.logExecutionError(agentId, workspaceId, 'ai_dispatch_failed', errorMsg, {
          status: response.status,
          statusText: response.statusText,
          conversationId: payload.conversationId,
        });
      }
    } catch (err: any) {
      const errorMsg = `Erreur de communication avec AI Runtime: ${err?.message || String(err)}`;
      console.error(`[Message-Handler] ${errorMsg}`);
      await this.logExecutionError(agentId, workspaceId, 'ai_dispatch_failed', errorMsg, {
        error: err?.message || String(err),
        conversationId: payload.conversationId,
      });
    }
  }

  private async withComposingPresence<T>(
    agentId: string,
    destinationJid: string,
    fn: () => Promise<T>
  ): Promise<T> {
    if (this.presenceSender && destinationJid) {
      this.presenceSender(agentId, destinationJid, 'composing').catch(() => {});
    }
    try {
      return await fn();
    } finally {
      if (this.presenceSender && destinationJid) {
        this.presenceSender(agentId, destinationJid, 'paused').catch(() => {});
      }
    }
  }

  public async handleIncomingMessage(
    agentId: string,
    msg: proto.IWebMessageInfo,
    options?: { skipAi?: boolean }
  ): Promise<void> {
    const rawJid = msg.key?.remoteJid;
    if (!rawJid || !msg.message) return;

    // 1. Filtrage et routage spécifique pour les Groupes WhatsApp (@g.us)
    if (rawJid.endsWith('@g.us')) {
      await this.handleIncomingGroupMessage(agentId, rawJid, msg, options);
      return;
    }

    // 2. Filtrage des chaînes (@newsletter)
    if (rawJid.endsWith('@newsletter')) {
      return;
    }

    const altJid = (msg.key as any)?.remoteJidAlt as string | undefined;

    // Normalisation de altJid s'il s'agit d'un JID ou d'un numéro brut
    let normalizedAlt: string | undefined;
    if (altJid) {
      const cleanAltDigits = altJid.replace(/@.*$/, '').replace(/:\d+$/, '').replace(/\D/g, '');
      if (cleanAltDigits) {
        normalizedAlt = `${cleanAltDigits}@s.whatsapp.net`;
      }
    }

    // Si le chat est un LID (@lid) et que altJid n'était pas fourni dans le message, tenter la résolution Baileys Signal lidMapping
    if (!normalizedAlt && rawJid.endsWith('@lid') && this.pnResolver) {
      try {
        const resolvedPn = await this.pnResolver(agentId, rawJid);
        if (resolvedPn) {
          const cleanPn = String(resolvedPn).replace(/@.*$/, '').replace(/:\d+$/, '').replace(/\D/g, '');
          if (cleanPn.length >= 7 && cleanPn.length <= 15) {
            normalizedAlt = `${cleanPn}@s.whatsapp.net`;
          }
        }
      } catch {
        // Fallback transparent si non résolu
      }
    }

    // Détermination du JID effectif et du numéro de contact (+237...)
    const effectiveJid = (normalizedAlt && normalizedAlt.endsWith('@s.whatsapp.net'))
      ? normalizedAlt
      : (rawJid.endsWith('@s.whatsapp.net') ? rawJid : undefined);

    const rawSenderNumber = effectiveJid
      ? effectiveJid.replace(/@.*$/, '').replace(/:\d+$/, '').replace(/\D/g, '')
      : rawJid.replace(/@.*$/, '').replace(/:\d+$/, '').replace(/\D/g, '');
    const contactPhoneNumber = `+${rawSenderNumber}`;
    const waMessageId = msg.key?.id || '';

    // DESTINATION WHATSAPP CRITIQUE : Toujours répondre et envoyer la présence au JID exact
    // d'où provient le message (rawJid). Si le contact écrit depuis un chat LID (@lid),
    // la réponse et l'indicateur "en train d'écrire..." doivent impérativement être envoyés au @lid
    // pour s'afficher dans son fil de discussion actif sur son téléphone !
    const destinationJid = rawJid;

    const imageDescriptor = extractImageDescriptor(msg.message);
    if (imageDescriptor) {
      await this.handleIncomingImageMessage({
        agentId,
        rawJid: destinationJid,
        contactPhoneNumber,
        pushName: msg.pushName || '',
        waMessageId,
        imageDescriptor,
        msg,
        skipAi: options?.skipAi,
      });
      return;
    }

    const unwrappedMsg = unwrapProtoMessage(msg.message);
    const docMessage = unwrappedMsg?.documentMessage;
    if (docMessage) {
      await this.handleIncomingDocumentMessage({
        agentId,
        rawJid: destinationJid,
        contactPhoneNumber,
        pushName: msg.pushName || '',
        waMessageId,
        docMessage,
        msg,
        skipAi: options?.skipAi,
      });
      return;
    }

    const textContent = this.extractMessageText(msg.message);
    const quotedMessageId = (unwrappedMsg as any)?.extendedTextMessage?.contextInfo?.stanzaId as string | undefined;
    if (textContent.trim()) {
      await this.handleIncomingTextMessage({
        agentId,
        rawJid: destinationJid,
        contactPhoneNumber,
        pushName: msg.pushName || '',
        waMessageId,
        textContent,
        quotedMessageId,
        skipAi: options?.skipAi,
      });
      return;
    }

    const audioDescriptor = extractAudioDescriptor(msg.message);
    if (!audioDescriptor) {
      const unwrappedKeys = Object.keys(unwrapProtoMessage(msg.message) || {});
      console.info(
        `[Message-Handler] Message non-texte/non-audio/non-image ignoré de ${rawJid} keys=[${unwrappedKeys.join(',')}]`
      );
      return;
    }

    await this.handleIncomingAudioMessage({
      agentId,
      msg,
      rawJid: destinationJid,
      contactPhoneNumber,
      pushName: msg.pushName || '',
      waMessageId,
      audioDescriptor,
      skipAi: options?.skipAi,
    });
  }

  private async handleIncomingTextMessage(params: {
    agentId: string;
    rawJid: string;
    contactPhoneNumber: string;
    pushName: string;
    waMessageId: string;
    textContent: string;
    quotedMessageId?: string;
    skipAi?: boolean;
  }): Promise<void> {
    const { data: ingestRes, error: ingestErr } = await this.supabase.rpc('worker_ingest_inbound_message', {
      p_agent_id: params.agentId,
      p_contact_phone: params.contactPhoneNumber,
      p_push_name: params.pushName,
      p_wa_message_id: params.waMessageId,
      p_content: params.textContent,
      p_worker_secret: process.env.WORKER_INTERNAL_SECRET || null,
    });

    if (ingestErr || !ingestRes) {
      console.error('[Message-Handler] Erreur ingestion message entrant:', ingestErr);
      return;
    }
    if (!ingestRes.ok) {
      console.info(`[Message-Handler] Message ignoré (${ingestRes.reason}) pour agent ${params.agentId}`);
      return;
    }

    const { agentStatus, conversationId, controlMode, messageId, workspaceId } = ingestRes as {
      ok: boolean;
      agentStatus: string;
      conversationId: string;
      controlMode: 'ai_active' | 'human_takeover' | 'paused';
      messageId: string;
      workspaceId?: string;
    };

    if (params.skipAi) {
      console.info(`[Message-Handler] Message texte ingéré en base avec skipAi: true (conversationId: ${conversationId}).`);
      return;
    }

    if (agentStatus !== 'active' && agentStatus !== 'connected') {
      console.info(`[Message-Handler] Agent ${params.agentId} inactif (statut: ${agentStatus}).`);
      return;
    }
    let effectiveControlMode = controlMode;
    if (effectiveControlMode === 'human_takeover') {
      effectiveControlMode = await this.checkAndRecoverControlMode(
        conversationId,
        effectiveControlMode,
        params.textContent
      );
    }
    if (effectiveControlMode === 'human_takeover' || effectiveControlMode === 'paused') {
      console.info(`[Message-Handler] Conversation ${conversationId} en mode ${effectiveControlMode}. L'IA ne répond pas.`);
      return;
    }

    const idempotencyKey = params.waMessageId ? `wa:${params.agentId}:${params.waMessageId}` : `msg:${messageId}`;

    // Interception de réponse du responsable de commandes via "@reponse <texte>"
    if (params.textContent.trim().toLowerCase().startsWith('@reponse') && workspaceId && this.messageSender) {
      const answer = params.textContent.replace(/^@reponse\s*/i, '').trim();
      if (answer) {
        try {
          const { data: logs } = await this.supabase
            .from('workspace_audit_logs')
            .select('message, created_at')
            .eq('workspace_id', workspaceId)
            .eq('event_type', 'order_escalation_requested')
            .order('created_at', { ascending: false })
            .limit(1);

          if (logs && logs.length > 0) {
            const phoneMatch = logs[0].message?.match(/client\s+([+0-9]+)/i);
            const targetPhone = phoneMatch ? phoneMatch[1] : null;
            if (targetPhone) {
              await this.messageSender(params.agentId, targetPhone, answer);
              await this.messageSender(
                params.agentId,
                params.contactPhoneNumber,
                `Confirmation : votre réponse a bien été transmise au client ${targetPhone}.`
              );
              return;
            }
          }
        } catch (e) {
          console.error('[Message-Handler] Erreur routage escalade @reponse:', e);
        }
      }
    }

    if (workspaceId) {
      try {
        const engineRes = await fetch(`${this.aiRuntimeEndpoint}/api/engine/route-event`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            workspaceId,
            agentId: params.agentId,
            contactPhoneNumber: params.contactPhoneNumber,
            contactName: params.pushName,
            messageText: params.textContent,
            waMessageId: params.waMessageId,
            quotedWaMessageId: params.quotedMessageId,
          }),
          signal: AbortSignal.timeout(3000),
        });

        if (engineRes.ok) {
          const engineData = (await engineRes.json()) as any;
          if (engineData.matched && (engineData.action === 'resumed_execution' || engineData.action === 'triggered_execution')) {
            console.info(`[Message-Handler] Message pris en charge par l'automatisation (${engineData.action})`);
            return;
          }
        }
      } catch (engineErr) {
        // En cas d'erreur ou timeout du moteur, le bot ne devient JAMAIS muet et continue son flux IA normal
      }
    }

    await this.withComposingPresence(params.agentId, params.rawJid, async () => {
      await this.dispatchToAiRuntime(
        {
          agentId: params.agentId,
          conversationId,
          contactPhoneNumber: params.contactPhoneNumber,
          replyJid: params.rawJid,
          incomingMessage: params.textContent,
          incomingMessageType: 'text',
          idempotencyKey,
          quotedMessageId: params.waMessageId,
        },
        workspaceId
      );
    });
  }

  private async handleIncomingImageMessage(params: {
    agentId: string;
    rawJid: string;
    contactPhoneNumber: string;
    pushName: string;
    waMessageId: string;
    imageDescriptor: IncomingImageDescriptor;
    msg: proto.IWebMessageInfo;
    skipAi?: boolean;
  }): Promise<void> {
    const captionText = (params.imageDescriptor.caption || '').trim();
    const placeholderContent = captionText ? `[Photo] ${captionText}` : '[Photo]';
    const initialMeta: ImageMessageMetadata = {
      mimeType: params.imageDescriptor.mimeType,
      fileSizeBytes: params.imageDescriptor.fileSizeBytes,
      caption: params.imageDescriptor.caption,
      processingStatus: 'completed',
    };

    const { data: ingestRes, error: ingestErr } = await this.supabase.rpc('worker_ingest_inbound_message', {
      p_agent_id: params.agentId,
      p_contact_phone: params.contactPhoneNumber,
      p_push_name: params.pushName,
      p_wa_message_id: params.waMessageId,
      p_content: placeholderContent,
      p_worker_secret: process.env.WORKER_INTERNAL_SECRET || null,
      p_message_type: 'image',
      p_image_metadata: initialMeta,
    });

    if (ingestErr || !ingestRes) {
      console.error('[Message-Handler] Erreur ingestion message image:', ingestErr);
      return;
    }
    if (!ingestRes.ok) {
      console.info(`[Message-Handler] Image ignorée (${ingestRes.reason}) pour agent ${params.agentId}`);
      return;
    }

    const { agentStatus, conversationId, controlMode, messageId, workspaceId } = ingestRes as {
      ok: boolean;
      agentStatus: string;
      conversationId: string;
      controlMode: 'ai_active' | 'human_takeover' | 'paused';
      messageId: string;
      workspaceId?: string;
    };

    if (params.skipAi) {
      console.info(`[Message-Handler] Message image ingéré en base avec skipAi: true (conversationId: ${conversationId}).`);
      return;
    }

    if (agentStatus !== 'active' && agentStatus !== 'connected') {
      console.info(`[Message-Handler] Agent ${params.agentId} inactif (statut: ${agentStatus}).`);
      return;
    }
    let effectiveControlMode = controlMode;
    if (effectiveControlMode === 'human_takeover') {
      effectiveControlMode = await this.checkAndRecoverControlMode(
        conversationId,
        effectiveControlMode,
        params.imageDescriptor?.caption || 'image'
      );
    }
    if (effectiveControlMode === 'human_takeover' || effectiveControlMode === 'paused') {
      console.info(`[Message-Handler] Conversation ${conversationId} en mode ${effectiveControlMode}. Image non traitée par l'IA.`);
      return;
    }

    const idempotencyKey = params.waMessageId ? `wa:${params.agentId}:${params.waMessageId}` : `msg:${messageId}`;

    if (!this.mediaDownloader) {
      console.error('[Message-Handler] mediaDownloader indisponible pour télécharger l\'image.');
      return;
    }

    await this.withComposingPresence(params.agentId, params.rawJid, async () => {
      let imageBuffer: Buffer | null = null;
      try {
        const preCheck = validateImageMetadataBeforeDownload(params.imageDescriptor);
        if (!preCheck.valid) {
          console.warn(`[Message-Handler] Métadonnées image invalides: ${preCheck.errorCode}`);
          await this.dispatchToAiRuntime(
            {
              agentId: params.agentId,
              conversationId,
              contactPhoneNumber: params.contactPhoneNumber,
              replyJid: params.rawJid,
              incomingMessage: params.imageDescriptor.caption || '',
              incomingMessageType: 'image',
              imageContext: {
                mimeType: params.imageDescriptor.mimeType || 'image/jpeg',
                isCorrupted: true,
                caption: params.imageDescriptor.caption || undefined,
              },
              idempotencyKey,
            },
            workspaceId
          );
          return;
        }

        imageBuffer = await this.mediaDownloader!(params.agentId, params.msg);
        if (!imageBuffer || imageBuffer.length === 0 || imageBuffer.length > MAX_IMAGE_BYTES) {
          console.warn('[Message-Handler] Image téléchargée vide ou trop volumineuse');
          await this.dispatchToAiRuntime(
            {
              agentId: params.agentId,
              conversationId,
              contactPhoneNumber: params.contactPhoneNumber,
              replyJid: params.rawJid,
              incomingMessage: params.imageDescriptor.caption || '',
              incomingMessageType: 'image',
              imageContext: {
                mimeType: params.imageDescriptor.mimeType || 'image/jpeg',
                isCorrupted: true,
                caption: params.imageDescriptor.caption || undefined,
              },
              idempotencyKey,
            },
            workspaceId
          );
          return;
        }

        const detectedFormat = inspectImageMagicBytes(imageBuffer);
        if (!detectedFormat) {
          console.warn('[Message-Handler] Format image corrompu ou magic bytes non reconnus');
          await this.dispatchToAiRuntime(
            {
              agentId: params.agentId,
              conversationId,
              contactPhoneNumber: params.contactPhoneNumber,
              replyJid: params.rawJid,
              incomingMessage: params.imageDescriptor.caption || '',
              incomingMessageType: 'image',
              imageContext: {
                mimeType: params.imageDescriptor.mimeType || 'image/jpeg',
                isCorrupted: true,
                caption: params.imageDescriptor.caption || undefined,
              },
              idempotencyKey,
            },
            workspaceId
          );
          return;
        }

        const mimeType = detectedFormat === 'jpeg' ? 'image/jpeg' : detectedFormat === 'png' ? 'image/png' : 'image/webp';
        const base64Data = imageBuffer.toString('base64');

        if (typeof this.supabase?.from === 'function' && imageBuffer.length <= 1048576 && messageId) {
          try {
            await this.supabase
              .from('messages')
              .update({
                image_metadata: {
                  ...initialMeta,
                  mimeType,
                  dataUrl: `data:${mimeType};base64,${base64Data}`,
                },
              })
              .eq('id', messageId);
          } catch {
            // ignore
          }
        }

        await this.dispatchToAiRuntime(
          {
            agentId: params.agentId,
            conversationId,
            contactPhoneNumber: params.contactPhoneNumber,
            replyJid: params.rawJid,
            incomingMessage: params.imageDescriptor.caption || '',
            incomingMessageType: 'image',
            imageContext: {
              mimeType,
              base64Data,
              caption: params.imageDescriptor.caption || undefined,
            },
            idempotencyKey,
            quotedMessageId: params.waMessageId,
          },
          workspaceId
        );
      } catch (imgErr: any) {
        console.error('[Message-Handler] Échec du téléchargement/traitement de l\'image:', imgErr);
        await this.dispatchToAiRuntime(
          {
            agentId: params.agentId,
            conversationId,
            contactPhoneNumber: params.contactPhoneNumber,
            replyJid: params.rawJid,
            incomingMessage: params.imageDescriptor.caption || '',
            incomingMessageType: 'image',
            imageContext: {
              mimeType: params.imageDescriptor.mimeType || 'image/jpeg',
              isCorrupted: true,
              caption: params.imageDescriptor.caption || undefined,
            },
            idempotencyKey,
          },
          workspaceId
        );
      } finally {
        if (imageBuffer) {
          imageBuffer.fill(0);
          imageBuffer = null;
        }
      }
    });
  }

  private async handleIncomingDocumentMessage(params: {
    agentId: string;
    rawJid: string;
    contactPhoneNumber: string;
    pushName: string;
    waMessageId: string;
    docMessage: proto.Message.IDocumentMessage;
    msg: proto.IWebMessageInfo;
    skipAi?: boolean;
  }): Promise<void> {
    const fileName = params.docMessage.fileName || 'document';
    const mimeType = params.docMessage.mimetype || 'application/octet-stream';
    const fileLength = Number(params.docMessage.fileLength || 0);
    const caption = params.docMessage.caption || '';
    const placeholderContent = `[Document: ${fileName}]${caption ? ` ${caption}` : ''}`;

    const { data: ingestRes, error: ingestErr } = await this.supabase.rpc('worker_ingest_inbound_message', {
      p_agent_id: params.agentId,
      p_contact_phone: params.contactPhoneNumber,
      p_push_name: params.pushName,
      p_wa_message_id: params.waMessageId,
      p_content: placeholderContent,
      p_worker_secret: process.env.WORKER_INTERNAL_SECRET || null,
      p_message_type: 'document',
      p_image_metadata: null,
    });

    if (ingestErr || !ingestRes || !ingestRes.ok) {
      console.error('[Message-Handler] Erreur ingestion message document:', ingestErr || ingestRes);
      return;
    }

    const { workspaceId, agentStatus, controlMode, conversationId, messageId } = ingestRes;

    if (params.skipAi) {
      console.info(`[Message-Handler] Message document ingéré en base avec skipAi: true (conversationId: ${conversationId}).`);
      return;
    }
    if (agentStatus !== 'active' && agentStatus !== 'connected') return;
    let effectiveControlMode = controlMode;
    if (effectiveControlMode === 'human_takeover') {
      effectiveControlMode = await this.checkAndRecoverControlMode(
        conversationId,
        effectiveControlMode,
        params.docMessage?.fileName || params.docMessage?.title || 'document'
      );
    }
    if (effectiveControlMode === 'human_takeover' || effectiveControlMode === 'paused') return;

    if (!this.mediaDownloader) {
      console.warn('[Message-Handler] Aucun mediaDownloader configuré pour télécharger le document');
      return;
    }

    await this.withComposingPresence(params.agentId, params.rawJid, async () => {
      let docBuffer: Buffer | null = null;
      try {
        docBuffer = await this.mediaDownloader!(params.agentId, params.msg);
        if (!docBuffer || docBuffer.length === 0) {
          throw new Error('Buffer de document vide');
        }

        const extraction = await this.documentService.extractDocumentContent(docBuffer, fileName, mimeType);

        if (typeof this.supabase?.from === 'function' && messageId && docBuffer) {
          try {
            await this.supabase
              .from('messages')
              .update({
                document_metadata: {
                  fileName,
                  mimeType,
                  fileSizeBytes: docBuffer.length,
                  format: extraction.format,
                  pageCount: extraction.pageCount,
                  processingStatus: 'completed',
                  dataUrl: docBuffer.length <= 2097152 ? `data:${mimeType};base64,${docBuffer.toString('base64')}` : null,
                },
              })
              .eq('id', messageId);
          } catch {
            // ignore
          }
        }

        const idempotencyKey = `doc:${params.waMessageId || messageId || Date.now()}`;

        await this.dispatchToAiRuntime(
          {
            agentId: params.agentId,
            conversationId,
            contactPhoneNumber: params.contactPhoneNumber,
            replyJid: params.rawJid,
            incomingMessage: caption,
            incomingMessageType: 'document',
            documentContext: {
              fileName,
              mimeType,
              fileSizeBytes: docBuffer.length,
              format: extraction.format,
              extractedText: extraction.text,
              summary: extraction.summary,
              isStandalone: !caption.trim(),
            },
            idempotencyKey,
            quotedMessageId: params.waMessageId,
          },
          workspaceId
        );
      } catch (docErr: any) {
        console.error('[Message-Handler] Erreur traitement document:', docErr);
        await this.dispatchToAiRuntime(
          {
            agentId: params.agentId,
            conversationId,
            contactPhoneNumber: params.contactPhoneNumber,
            replyJid: params.rawJid,
            incomingMessage: caption,
            incomingMessageType: 'document',
            documentContext: {
              fileName,
              mimeType,
              fileSizeBytes: fileLength,
              format: 'unknown',
              extractedText: '',
              summary: `Erreur de traitement du fichier (${docErr.message})`,
              isStandalone: !caption.trim(),
            },
            idempotencyKey: `doc:${params.waMessageId || messageId || Date.now()}`,
          },
          workspaceId
        );
      } finally {
        if (docBuffer) {
          docBuffer.fill(0);
          docBuffer = null;
        }
      }
    });
  }

  private async handleIncomingAudioMessage(params: {
    agentId: string;
    msg: proto.IWebMessageInfo;
    rawJid: string;
    contactPhoneNumber: string;
    pushName: string;
    waMessageId: string;
    audioDescriptor: NonNullable<ReturnType<typeof extractAudioDescriptor>>;
    skipAi?: boolean;
  }): Promise<void> {
    const initialMeta: VoiceMessageMetadata = {
      durationSeconds: params.audioDescriptor.durationSeconds,
      mimeType: params.audioDescriptor.mimeType,
      fileSizeBytes: params.audioDescriptor.fileSizeBytes,
      isVoiceNote: params.audioDescriptor.isVoiceNote,
      processingStatus: 'queued',
    };

    const placeholderContent = params.audioDescriptor.durationSeconds
      ? `[Message vocal - ${params.audioDescriptor.durationSeconds}s]`
      : '[Message vocal]';

    // 1. Ingestion + contrôle serveur strict des droits d'abonnement AVANT tout téléchargement
    const { data: ingestRes, error: ingestErr } = await this.supabase.rpc('worker_ingest_audio_message', {
      p_agent_id: params.agentId,
      p_contact_phone: params.contactPhoneNumber,
      p_push_name: params.pushName,
      p_wa_message_id: params.waMessageId,
      p_content: placeholderContent,
      p_voice_metadata: initialMeta,
      p_worker_secret: process.env.WORKER_INTERNAL_SECRET || null,
    });

    if (ingestErr || !ingestRes) {
      console.error('[Message-Handler] Erreur ingestion message audio:', ingestErr);
      return;
    }
    if (!ingestRes.ok) {
      console.info(`[Message-Handler] Audio ignoré (${ingestRes.reason}) pour agent ${params.agentId}`);
      return;
    }

    const {
      workspaceId,
      agentStatus,
      agentLanguage,
      hasVoiceUnderstanding,
      conversationId,
      controlMode,
      preferredLanguage,
      messageId,
    } = ingestRes as {
      ok: boolean;
      workspaceId: string;
      agentStatus: string;
      agentLanguage?: 'fr' | 'en';
      hasVoiceUnderstanding: boolean;
      conversationId: string;
      controlMode: 'ai_active' | 'human_takeover' | 'paused';
      preferredLanguage?: 'fr' | 'en' | null;
      messageId: string;
    };

    if (params.skipAi) {
      console.info(`[Message-Handler] Message audio ingéré en base avec skipAi: true (conversationId: ${conversationId}).`);
      return;
    }

    if (agentStatus !== 'active' && agentStatus !== 'connected') {
      console.info(`[Message-Handler] Agent ${params.agentId} inactif (statut: ${agentStatus}). Audio non traité.`);
      return;
    }
    let effectiveControlMode = controlMode;
    if (effectiveControlMode === 'human_takeover') {
      effectiveControlMode = await this.checkAndRecoverControlMode(
        conversationId,
        effectiveControlMode,
        'audio'
      );
    }
    if (effectiveControlMode === 'human_takeover' || effectiveControlMode === 'paused') {
      console.info(`[Message-Handler] Conversation ${conversationId} en mode ${effectiveControlMode}. Audio non téléchargé.`);
      return;
    }

    const idempotencyKey = params.waMessageId ? `wa:${params.agentId}:${params.waMessageId}` : `msg:${messageId}`;

    // 2. RÈGLE COMMERCIALE ABSOLUE : Free => aucun téléchargement audio, aucun appel Whisper, réponse texte stricte
    if (!hasVoiceUnderstanding) {
      console.info(`[Message-Handler] Vocal bloqué sur plan Free (conv=${conversationId}). Aucun média téléchargé.`);
      await this.withComposingPresence(params.agentId, params.rawJid, async () => {
        await this.dispatchToAiRuntime(
          {
            agentId: params.agentId,
            conversationId,
            contactPhoneNumber: params.contactPhoneNumber,
            replyJid: params.rawJid,
            incomingMessage: '',
            incomingMessageType: 'audio',
            idempotencyKey,
            voiceContext: {
              messageId,
              waMessageId: params.waMessageId,
              entitlementBlocked: true,
              preferredLanguage: preferredLanguage || agentLanguage || 'fr',
              voiceMetadata: {
                ...initialMeta,
                processingStatus: 'blocked_free',
                comprehensionStatus: 'insufficient',
                blockedReason: 'free_plan',
              },
            },
          },
          workspaceId
        );
      });
      return;
    }

    // 3. Plan payant actif : validation métadonnées avant téléchargement
    const preCheck = validateAudioMetadataBeforeDownload(params.audioDescriptor);
    if (!preCheck.valid) {
      const failMeta: VoiceMessageMetadata = {
        ...initialMeta,
        processingStatus: 'failed',
        qualityCategory: 'unsupported',
        comprehensionStatus: 'insufficient',
        blockedReason: 'unsupported',
        errorCode: preCheck.errorCode,
      };
      await this.persistVoiceFailure(workspaceId, params.agentId, conversationId, messageId, params.waMessageId, failMeta, preCheck.errorCode);
      await this.withComposingPresence(params.agentId, params.rawJid, async () => {
        await this.dispatchToAiRuntime(
          {
            agentId: params.agentId,
            conversationId,
            contactPhoneNumber: params.contactPhoneNumber,
            replyJid: params.rawJid,
            incomingMessage: '',
            incomingMessageType: 'audio',
            idempotencyKey,
            voiceContext: {
              messageId,
              waMessageId: params.waMessageId,
              entitlementBlocked: false,
              preferredLanguage: preferredLanguage || agentLanguage || 'fr',
              voiceMetadata: failMeta,
            },
          },
          workspaceId
        );
      });
      return;
    }

    if (!this.mediaDownloader) {
      console.error('[Message-Handler] mediaDownloader indisponible pour télécharger le vocal.');
      return;
    }

    // 4. Téléchargement en mémoire uniquement + nettoyage garanti dans finally
    await this.withComposingPresence(params.agentId, params.rawJid, async () => {
      let audioBuffer: Buffer | null = null;
      try {
        audioBuffer = await this.mediaDownloader!(params.agentId, params.msg);
        if (!audioBuffer || audioBuffer.length === 0 || audioBuffer.length > MAX_VOICE_BYTES || !inspectAudioMagicBytes(audioBuffer)) {
          const invalidMeta: VoiceMessageMetadata = {
            ...initialMeta,
            fileSizeBytes: audioBuffer ? audioBuffer.length : 0,
            processingStatus: 'failed',
            qualityCategory: 'unsupported',
            comprehensionStatus: 'insufficient',
            blockedReason: 'unsupported',
            errorCode: 'invalid_or_corrupted_audio',
          };
          await this.persistVoiceFailure(workspaceId, params.agentId, conversationId, messageId, params.waMessageId, invalidMeta, 'invalid_or_corrupted_audio');
          await this.dispatchToAiRuntime(
            {
              agentId: params.agentId,
              conversationId,
              contactPhoneNumber: params.contactPhoneNumber,
              replyJid: params.rawJid,
              incomingMessage: '',
              incomingMessageType: 'audio',
              idempotencyKey,
              voiceContext: {
                messageId,
                waMessageId: params.waMessageId,
                entitlementBlocked: false,
                preferredLanguage: preferredLanguage || agentLanguage || 'fr',
                voiceMetadata: invalidMeta,
              },
            },
            workspaceId
          );
          return;
        }

        const speechRes = await requestSpeechTranscription({
          speechWorkerEndpoint: this.speechWorkerEndpoint,
          audioBuffer,
          claimedMime: params.audioDescriptor.mimeType,
          correlationId: messageId,
        });

        const resolvedLang =
          speechRes.detectedLanguage === 'fr' || speechRes.detectedLanguage === 'en'
            ? speechRes.detectedLanguage
            : preferredLanguage || agentLanguage || 'fr';

        const updatedMeta: VoiceMessageMetadata = {
          ...initialMeta,
          durationSeconds: speechRes.durationSeconds || initialMeta.durationSeconds,
          fileSizeBytes: audioBuffer.length,
          detectedLanguage: speechRes.detectedLanguage,
          transcript: speechRes.transcript || '',
          qualityCategory: speechRes.qualityCategory,
          processingStatus: speechRes.ok ? 'completed' : 'failed',
          processingMs: speechRes.processingMs || null,
          errorCode: speechRes.errorCode || null,
          audioDataUrl:
            audioBuffer.length <= 2097152
              ? `data:${params.audioDescriptor.mimeType || 'audio/ogg'};base64,${audioBuffer.toString('base64')}`
              : null,
        };

        const persistedContent =
          speechRes.transcript && speechRes.transcript.trim()
            ? speechRes.transcript.trim()
            : placeholderContent;

        await this.supabase.rpc('worker_update_voice_result', {
          p_message_id: messageId,
          p_conversation_id: conversationId,
          p_wa_message_id: params.waMessageId,
          p_workspace_id: workspaceId,
          p_agent_id: params.agentId,
          p_content: persistedContent,
          p_voice_metadata: updatedMeta,
          p_preferred_language: resolvedLang,
          p_job_status: speechRes.ok ? 'completed' : 'failed',
          p_processing_ms: speechRes.processingMs || null,
          p_error_code: speechRes.errorCode || null,
          p_worker_secret: process.env.WORKER_INTERNAL_SECRET || null,
        });

        await this.dispatchToAiRuntime(
          {
            agentId: params.agentId,
            conversationId,
            contactPhoneNumber: params.contactPhoneNumber,
            replyJid: params.rawJid,
            incomingMessage: speechRes.transcript || '',
            incomingMessageType: 'audio',
            idempotencyKey,
            quotedMessageId: params.waMessageId,
            voiceContext: {
              messageId,
              waMessageId: params.waMessageId,
              entitlementBlocked: false,
              preferredLanguage: resolvedLang,
              voiceMetadata: updatedMeta,
              speechSignals: {
                languageProbability: speechRes.languageProbability,
                avgLogprob: speechRes.avgLogprob ?? null,
                noSpeechProb: speechRes.noSpeechProb ?? null,
                speechRatio: speechRes.speechRatio ?? null,
              },
            },
          },
          workspaceId
        );
      } catch (err) {
        const errCode = err instanceof Error ? err.message.slice(0, 80) : 'audio_processing_error';
        console.error(`[Message-Handler] Échec traitement vocal (msg=${messageId}):`, errCode);
        const errMeta: VoiceMessageMetadata = {
          ...initialMeta,
          processingStatus: 'failed',
          qualityCategory: 'processing_error',
          comprehensionStatus: 'insufficient',
          blockedReason: 'processing_error',
          errorCode: 'speech_processing_error',
        };
        await this.persistVoiceFailure(workspaceId, params.agentId, conversationId, messageId, params.waMessageId, errMeta, 'speech_processing_error');
        await this.dispatchToAiRuntime(
          {
            agentId: params.agentId,
            conversationId,
            contactPhoneNumber: params.contactPhoneNumber,
            replyJid: params.rawJid,
            incomingMessage: '',
            incomingMessageType: 'audio',
            idempotencyKey,
            voiceContext: {
              messageId,
              waMessageId: params.waMessageId,
              entitlementBlocked: false,
              preferredLanguage: preferredLanguage || agentLanguage || 'fr',
              voiceMetadata: errMeta,
            },
          },
          workspaceId
        );
      } finally {
        if (audioBuffer) {
          audioBuffer.fill(0);
          audioBuffer = null;
        }
      }
    });
  }

  private async persistVoiceFailure(
    workspaceId: string,
    agentId: string,
    conversationId: string,
    messageId: string,
    waMessageId: string,
    meta: VoiceMessageMetadata,
    errorCode: string
  ): Promise<void> {
    await this.supabase.rpc('worker_update_voice_result', {
      p_message_id: messageId,
      p_conversation_id: conversationId,
      p_wa_message_id: waMessageId,
      p_workspace_id: workspaceId,
      p_agent_id: agentId,
      p_content: '',
      p_voice_metadata: meta,
      p_job_status: 'failed',
      p_error_code: errorCode,
      p_worker_secret: process.env.WORKER_INTERNAL_SECRET || null,
    });
  }

  /**
   * Traitement sécurisé des messages reçus dans un Groupe WhatsApp (@g.us)
   * Intègre la modération automatique (anti-lien, anti-spam, toxicité)
   * et l'intelligence conversationnelle contextuelle en 3 modes (intelligent, invitation, silencieux)
   */
  private async handleIncomingGroupMessage(
    agentId: string,
    groupJid: string,
    msg: proto.IWebMessageInfo,
    options?: { skipAi?: boolean }
  ): Promise<void> {
    const { data: config, error: configErr } = await this.supabase.rpc('worker_get_group_config', {
      p_agent_id: agentId,
      p_group_jid: groupJid,
      p_worker_secret: process.env.WORKER_INTERNAL_SECRET || null,
    });

    if (configErr) {
      console.warn(`[WA-Worker] Erreur worker_get_group_config pour groupe ${groupJid}:`, configErr.message);
      return;
    }

    // Opt-in strict : seuls les groupes explicitement configurés et actifs sont traités.
    // Évite tout spam sur les groupes personnels/publics non configurés lors d'un flush hors-ligne.
    if (!config || !config.is_active) {
      console.info(`[WA-Group] Groupe ${groupJid} non configuré ou inactif pour agent ${agentId}. Message ignoré.`);
      return;
    }

    let groupMeta: any = null;
    if (this.groupMetadataFetcher) {
      try {
        groupMeta = await this.groupMetadataFetcher(agentId, groupJid);
      } catch {}
    }

    const effectiveConfig = {
      ...config,
      group_name: config.group_name || groupMeta?.subject || 'Groupe WhatsApp',
    };

    const textContent = this.extractMessageText(msg.message);
    const cleanText = textContent.trim();
    const lower = cleanText.toLowerCase();

    // Commandes slash prioritaires (/boost, /goal, /aide, /services, etc.) et détection de mots-clés
    const isSlashCommand = /(?:^|\s)\/(?:boost|goal|aide|help|services?|menu|catalogue|tarifs?|infos?|contact)\b/i.test(cleanText);
    const hasBoostOrGoal = /(?:^|\s)\/(?:boost|goal)\b/i.test(cleanText) || /\b(?:boost|goal)\b/i.test(lower);

    if (options?.skipAi) {
      try {
        await this.supabase.rpc('worker_ingest_inbound_message', {
          p_agent_id: agentId,
          p_contact_phone: groupJid,
          p_push_name: effectiveConfig.group_name || 'Groupe WhatsApp',
          p_wa_message_id: msg.key?.id || '',
          p_content: textContent,
          p_worker_secret: process.env.WORKER_INTERNAL_SECRET || null,
        });
        console.info(`[WA-Worker] Message de groupe ${groupJid} ingéré en base avec skipAi: true.`);
      } catch (ingestErr) {
        console.error('[WA-Worker] Erreur ingestion historique message de groupe:', ingestErr);
      }
      return;
    }

    const unwrappedMsg = unwrapProtoMessage(msg.message);
    const contextInfo =
      (unwrappedMsg as any)?.extendedTextMessage?.contextInfo ||
      (unwrappedMsg as any)?.imageMessage?.contextInfo ||
      (unwrappedMsg as any)?.videoMessage?.contextInfo ||
      (unwrappedMsg as any)?.documentMessage?.contextInfo ||
      (msg.message as any)?.extendedTextMessage?.contextInfo;

    const mentions: string[] = contextInfo?.mentionedJid || [];
    const quotedParticipant = contextInfo?.participant as string | undefined;
    const participantJid = (msg.key?.participant || (msg as any)?.participant || '') as string;
    const isFromMe = Boolean(msg.key?.fromMe);

    // Ne jamais répondre à ses propres messages ordinaires (anti-boucle),
    // mais autoriser les commandes explicites (/boost, /goal, slash commands) même si envoyées depuis le compte du bot pour test
    if (isFromMe && !isSlashCommand && !hasBoostOrGoal) {
      return;
    }

    // Résolution robuste du vrai numéro de téléphone du participant (Téléphone réel vs LID WhatsApp interne)
    let realPhoneDigits = '';
    const rawDigits = participantJid.replace(/@.*$/, '').replace(/:\d+$/, '').replace(/\D/g, '');

    // 1. Si le participant est un JID téléphonique standard @s.whatsapp.net
    if (participantJid.endsWith('@s.whatsapp.net')) {
      realPhoneDigits = rawDigits;
    }

    // 2. Si le participant est un LID (@lid), récupérer le numéro réel résolu via Baileys Signal lidMapping
    if (!realPhoneDigits) {
      const pnCandidate = (msg.key as any)?.participantPn || (msg.key as any)?.participantAlt || (msg as any)?.participantPn;
      if (pnCandidate) {
        const cleanPn = String(pnCandidate).replace(/@.*$/, '').replace(/:\d+$/, '').replace(/\D/g, '');
        if (cleanPn.length >= 7 && cleanPn.length <= 15) {
          realPhoneDigits = cleanPn;
        }
      }
    }

    // 3. Si toujours non résolu, inspecter les métadonnées du groupe WhatsApp
    if (!groupMeta && this.groupMetadataFetcher) {
      try {
        groupMeta = await this.groupMetadataFetcher(agentId, groupJid);
      } catch {}
    }

    if (!realPhoneDigits && groupMeta?.participants) {
      const foundPart = groupMeta.participants.find(
        (p: any) => p.lid === participantJid || p.id === participantJid || (p as any).lidJid === participantJid
      );
      if (foundPart) {
        if (foundPart.id && foundPart.id.endsWith('@s.whatsapp.net')) {
          realPhoneDigits = foundPart.id.replace(/@.*$/, '').replace(/\D/g, '');
        } else if ((foundPart as any).phoneNumber) {
          realPhoneDigits = String((foundPart as any).phoneNumber).replace(/\D/g, '');
        }
      }
    }

    // Détermination du numéro de téléphone E.164 et du libellé de mention lisible
    const participantPhone = realPhoneDigits ? `+${realPhoneDigits}` : participantJid;
    const pushNameClean = (msg.pushName || '').trim();
    const mentionLabel = realPhoneDigits ? `@${realPhoneDigits}` : (pushNameClean ? `@${pushNameClean}` : 'ce membre');

    // Mentions natives Baileys pour notification en groupe
    const targetMentionJids: string[] = [];
    if (participantJid) targetMentionJids.push(participantJid);
    if (realPhoneDigits) targetMentionJids.push(`${realPhoneDigits}@s.whatsapp.net`);

    // 1. MODÉRATION ET PROTECTION AUTOMATIQUE (SECTION 6)
    const isModerationActive = effectiveConfig.feature_moderation !== false || effectiveConfig.feature_anti_link === true;
    if (isModerationActive) {
      // A. Protection contre les liens non autorisés
      const hasLink = /(?:https?:\/\/|www\.)[^\s]+|wa\.me\/[^\s]+|[a-zA-Z0-9-]+\.(?:com|org|net|io|me|fr|cm|app|ai|tech|store|xyz|link|online)\b[^\s]*/i.test(textContent);
      if (hasLink && (effectiveConfig.feature_anti_link || effectiveConfig.moderation_rules?.block_unauthorized_links)) {
        let isGroupAdmin = false;
        try {
          if (groupMeta?.participants) {
            const p = groupMeta.participants.find(
              (part: any) =>
                part.id === participantJid ||
                part.lid === participantJid ||
                (realPhoneDigits && part.id?.includes(realPhoneDigits))
            );
            if (p && (p.admin === 'admin' || p.admin === 'superadmin')) {
              isGroupAdmin = true;
            }
          }
        } catch {
          // Erreur lecture metadata
        }

        const allowedSenders: string[] = effectiveConfig.allowed_link_senders || [];
        const isWhitelisted = allowedSenders.some(
          (s) =>
            s === participantPhone ||
            (realPhoneDigits && s === realPhoneDigits) ||
            (realPhoneDigits && s === `+${realPhoneDigits}`) ||
            s === participantJid
        );

        if (!isGroupAdmin && !isWhitelisted) {
          console.warn(`[WA-Moderation] Lien non autorisé de ${participantPhone} (${mentionLabel}) dans groupe ${groupJid}`);

          if (this.messageDeleter && msg.key) {
            await this.messageDeleter(agentId, groupJid, msg.key).catch(() => {});
          }

          if (this.messageSender) {
            await this.messageSender(
              agentId,
              groupJid,
              `[Rappel sécurité] ${mentionLabel}, le partage de liens non autorisés est strictement interdit dans ce groupe.`,
              {
                quotedMessageId: msg.key?.id || undefined,
                participant: participantJid,
                mentions: targetMentionJids,
              }
            ).catch(() => {});
          }

          let warningCount = 1;
          try {
            const { data: infRes } = await this.supabase.rpc('worker_record_group_infraction', {
              p_agent_id: agentId,
              p_group_jid: groupJid,
              p_participant_phone: participantPhone,
              p_violation_type: 'unauthorized_link',
              p_worker_secret: process.env.WORKER_INTERNAL_SECRET || null,
            });
            if (infRes?.warning_count) warningCount = infRes.warning_count;
          } catch (infErr) {
            console.error('[WA-Moderation] Erreur enregistrement infraction:', infErr);
          }

          try {
            await this.supabase.rpc('worker_log_moderation_action', {
              p_agent_id: agentId,
              p_group_jid: groupJid,
              p_participant_jid: participantJid,
              p_participant_phone: participantPhone,
              p_violation_type: 'unauthorized_link',
              p_content_snippet: textContent.slice(0, 150),
              p_action_taken: 'deleted',
              p_warning_number: warningCount,
              p_details: { linkDetected: true },
              p_worker_secret: process.env.WORKER_INTERNAL_SECRET || null,
            });
          } catch {}

          const maxWarnings = effectiveConfig.moderation_rules?.max_warnings || 3;
          if (effectiveConfig.moderation_rules?.auto_kick && warningCount >= maxWarnings && this.groupParticipantManager) {
            await this.groupParticipantManager(agentId, groupJid, [participantJid], 'remove').catch(() => {});
          }

          return;
        }
      }

      // B. Protection contre le marketing non autorisé
      const hasSpam = /(?:promo(?:tion)?\s+exceptionnelle|rejoignez\s+(?:mon|notre)\s+canal|gagnez\s+de\s+l['’]argent|investissement\s+rentable|crypto\s+(?:signal|pump)|opportunit[ée]\s+unique|d[ée]marrage\s+imm[ée]diat\s+revenus)/i.test(textContent);
      if (hasSpam && effectiveConfig.moderation_rules?.block_commercial_ads) {
        if (this.messageDeleter && msg.key) {
          await this.messageDeleter(agentId, groupJid, msg.key).catch(() => {});
        }
        if (this.messageSender) {
          await this.messageSender(
            agentId,
            groupJid,
            `[Rappel modération] ${mentionLabel}, les promotions commerciales et démarchages non autorisés sont interdits dans ce groupe.`,
            {
              quotedMessageId: msg.key?.id || undefined,
              participant: participantJid,
              mentions: targetMentionJids,
            }
          ).catch(() => {});
        }
        try {
          await this.supabase.rpc('worker_record_group_infraction', {
            p_agent_id: agentId,
            p_group_jid: groupJid,
            p_participant_phone: participantPhone,
            p_violation_type: 'commercial_spam',
            p_worker_secret: process.env.WORKER_INTERNAL_SECRET || null,
          });
        } catch {}
        return;
      }
    }

    // 2. PARTICIPANTS AUTORISÉS (si liste blanche configurée)
    if (effectiveConfig.allowed_participants && effectiveConfig.allowed_participants.length > 0) {
      const isAllowed = effectiveConfig.allowed_participants.some(
        (p: string) =>
          p === participantPhone ||
          (realPhoneDigits && p === realPhoneDigits) ||
          (realPhoneDigits && p === `+${realPhoneDigits}`) ||
          p === participantJid
      );
      if (!isAllowed) return;
    }

    // 3. INTELLIGENCE CONVERSATIONNELLE DES GROUPES (SECTION 4)
    if (effectiveConfig.feature_conversational_intelligence === false) {
      return;
    }

    // Mode 3 : Silencieux
    if (effectiveConfig.monitor_mode === 'silent') {
      return;
    }

    const botIdentity = this.botIdentityFetcher ? this.botIdentityFetcher(agentId) : undefined;
    const botPhoneDigits = botIdentity?.phoneNumber ? botIdentity.phoneNumber.replace(/\D/g, '') : '';
    const botJid = botIdentity?.jid;
    const botLid = botIdentity?.lid;

    // Détection si le message cite nativement un message du bot
    const isBotQuoted = Boolean(
      quotedParticipant &&
        ((botJid && quotedParticipant === botJid) ||
          (botLid && quotedParticipant.includes(botLid)) ||
          (botPhoneDigits && quotedParticipant.includes(botPhoneDigits)) ||
          quotedParticipant.includes(agentId))
    );

    // Détection si le bot est explicitement mentionné dans les métadonnées WhatsApp ou le texte
    const isBotMentioned = Boolean(
      mentions.some((m: string) =>
        (botJid && m === botJid) ||
        (botLid && m.includes(botLid)) ||
        (botPhoneDigits && m.includes(botPhoneDigits))
      ) ||
      (botPhoneDigits && textContent.includes(`@${botPhoneDigits}`)) ||
      (botLid && textContent.includes(`@${botLid}`)) ||
      /@(?:bot|agent|innoica)\b/i.test(textContent)
    );

    const matchedKeyword = Boolean(
      isSlashCommand ||
      hasBoostOrGoal ||
      (effectiveConfig.keywords || []).some((kw: string) => lower.includes(kw.toLowerCase()))
    );

    const isDirectlyAddressed = isBotMentioned || isBotQuoted || isSlashCommand || hasBoostOrGoal;

    // Mode 2 : Sur invitation / mentions_only
    if (effectiveConfig.monitor_mode === 'invitation' || effectiveConfig.monitor_mode === 'mentions_only') {
      if (!isDirectlyAddressed && !matchedKeyword) {
        return;
      }
    }

    // Mode 1 : Intelligent (mode par défaut)
    let isAllowedGroupGreeting = false;
    if (effectiveConfig.monitor_mode === 'intelligent' || effectiveConfig.monitor_mode === 'smart_needed' || !effectiveConfig.monitor_mode) {
      if (!isDirectlyAddressed && !matchedKeyword) {
        const lastSpontaneous = this.lastGroupSpontaneousReplyTime.get(groupJid) || 0;
        if (Date.now() - lastSpontaneous < 25000) {
          return;
        }

        const allowsGreetings = /\b(?:salutations?|saluer|greetings?|greet|bonjour|bonsoir)\b/i.test(
          effectiveConfig.custom_instructions || ''
        );

        const lowerNoEmoji = lower.replace(/[\p{Extended_Pictographic}\uFE0F]/gu, '').trim();
        const isCasualGreeting =
          /^(?:bonjour|bonsoir|salut|slt|hello|hi|hey|coucou|cc|yo|bjr|bsr|salam|good\s+(?:morning|afternoon|evening))(?:\s+(?:tout le monde|à tous|a tous|le groupe|les amis|l['’]équipe|la famille|everyone|all))?[\s.!?,]*$/i.test(
            lowerNoEmoji
          );

        if (isCasualGreeting) {
          if (!allowsGreetings) {
            return;
          }
          isAllowedGroupGreeting = true;
        } else {
          const isNoise =
            cleanText.length < 4 ||
            /^(?:ok|d['’]?accord|merci|merci beaucoup|haha|hahaha|mdr|lol|super|cool|top|parfait|bien|yes|oui|non|c['’]est bon)[\s.!?,]*$/i.test(lower);

          if (isNoise) return;

          const isDirectPrivateDialogue =
            /@\d{6,}/.test(cleanText) ||
            /^[A-Z][a-z]+,\s+(?:tu|te|toi|vous|ta|ton)/i.test(cleanText);

          if (isDirectPrivateDialogue) {
            return;
          }

          const hasQuestion = cleanText.includes('?') && cleanText.length >= 6;
          const hasInterrogativePhrase =
            /(?:est[- ]ce que|comment|pourquoi|o[uù] (?:est|sont|se trouve)|combien|qui peut|qui a|avez[- ]vous|quel|quelle|quels|quelles|savez[- ]vous|pouvez[- ]vous|y a[- ]t[- ]il|c['’]est quoi|qu['’]est[- ]ce)/i.test(
              lower
            );
          const hasHelpRequest =
            /(?:besoin d['’]aide|aidez[- ]moi|au secours|qui m['’]aide|assistance|renseignement|information svp|probl[èe]me)/i.test(
              lower
            );

          if (!hasQuestion && !hasInterrogativePhrase && !hasHelpRequest) {
            return;
          }
        }

        this.lastGroupSpontaneousReplyTime.set(groupJid, Date.now());
      }
    }

    // Réponse de l'IA conversationnelle dans le groupe
    try {
      const { data: ingestRes, error: ingestErr } = await this.supabase.rpc('worker_ingest_inbound_message', {
        p_agent_id: agentId,
        p_contact_phone: groupJid,
        p_push_name: effectiveConfig.group_name || 'Groupe WhatsApp',
        p_wa_message_id: msg.key?.id || '',
        p_content: textContent,
        p_worker_secret: process.env.WORKER_INTERNAL_SECRET || null,
      });

      if (ingestErr || !ingestRes || !ingestRes.ok) {
        console.error('[WA-Worker] Erreur ingestion message de groupe:', ingestErr || ingestRes);
        return;
      }

      if (ingestRes.agentStatus && ingestRes.agentStatus !== 'active' && ingestRes.agentStatus !== 'connected') {
        console.info(`[WA-Worker] Agent ${agentId} inactif (statut: ${ingestRes.agentStatus}). Groupe ${groupJid} ignoré.`);
        return;
      }

      if (ingestRes.controlMode === 'human_takeover' || ingestRes.controlMode === 'paused') {
        console.info(`[WA-Worker] Groupe ${groupJid} en mode ${ingestRes.controlMode}. L'IA n'intervient pas.`);
        return;
      }

      let resolvedWorkspaceId = ingestRes.workspaceId || effectiveConfig.workspace_id;
      if (!resolvedWorkspaceId) {
        try {
          const { data: agent } = await this.supabase
            .from('agents')
            .select('workspace_id')
            .eq('id', agentId)
            .single();
          resolvedWorkspaceId = agent?.workspace_id;
        } catch {}
      }

      const senderName = pushNameClean
        ? (realPhoneDigits ? `${pushNameClean} (+${realPhoneDigits})` : pushNameClean)
        : (realPhoneDigits ? `+${realPhoneDigits}` : 'Membre du groupe');
      const customRules = effectiveConfig.custom_instructions ? `\n[Consignes spécifiques du groupe] : ${effectiveConfig.custom_instructions}` : '';

      let commandContext = '';
      if (isSlashCommand || hasBoostOrGoal) {
        if (/boost/i.test(cleanText)) {
          commandContext = '\n[Action demandée: /boost] : L\'utilisateur demande un /boost. Formule une réponse dynamique, stimulante et commerciale mettant en valeur les opportunités, résultats et solutions offerts par notre entreprise pour booster son activité. Ne réponds JAMAIS [NO_REPLY] pour cette commande.';
        } else if (/goal/i.test(cleanText)) {
          commandContext = '\n[Action demandée: /goal] : L\'utilisateur demande le /goal. Présente clairement la mission principale, les objectifs et la valeur ajoutée de notre agent et de nos solutions pour les membres. Ne réponds JAMAIS [NO_REPLY] pour cette commande.';
        } else if (/aide|help/i.test(cleanText)) {
          commandContext = '\n[Action demandée: /aide] : Présente brièvement les commandes disponibles dans ce groupe (/boost, /goal, /services, /tarifs) et comment l\'agent peut aider les membres. Ne réponds JAMAIS [NO_REPLY] pour cette commande.';
        } else if (/services?|menu|catalogue|tarifs?/i.test(cleanText)) {
          commandContext = '\n[Action demandée: /services] : Présente de façon claire et concise nos services et offres phares selon ta base de connaissances et ton catalogue. Ne réponds JAMAIS [NO_REPLY] pour cette commande.';
        }
      } else if (isAllowedGroupGreeting) {
        commandContext = '\n[Action demandée: Salutation] : Les consignes spécifiques du groupe demandent de répondre aux salutations. Formule une salutation chaleureuse, polie et très courte (1 à 2 phrases). Ne réponds JAMAIS [NO_REPLY] pour cette salutation.';
      }

      const formattedMessage = `[Message dans le groupe WhatsApp "${effectiveConfig.group_name}" de la part de ${senderName}]\n${textContent}${customRules}${commandContext}\n(Consigne: Tu réponds dans le groupe WhatsApp en citant nativement le message ci-dessus. WhatsApp affiche déjà la citation et l'identité du membre, donc tu ne dois JAMAIS répéter son message et tu ne dois JAMAIS commencer ta réponse par son numéro de téléphone ou un @tag (ex: ne commence jamais par @237... ou un faux numéro). Si le message est une commande (/boost, /goal, aide, services) ou s'adresse directement à toi, réponds avec précision et enthousiasme. Si c'est une discussion privée hors-sujet entre d'autres membres, réponds strictement [NO_REPLY]. Si tu réponds, formule une réponse concise, directe et polie en 1 à 3 phrases).`;

      await this.dispatchToAiRuntime(
        {
          agentId,
          conversationId: ingestRes.conversationId,
          contactPhoneNumber: realPhoneDigits ? `+${realPhoneDigits}` : participantPhone,
          replyJid: groupJid,
          incomingMessage: formattedMessage,
          rawIncomingMessage: textContent,
          incomingMessageType: 'text',
          idempotencyKey: `grp:${msg.key?.id || Date.now()}`,
          quotedMessageId: msg.key?.id || undefined,
          participantJid: participantJid || (realPhoneDigits ? `${realPhoneDigits}@s.whatsapp.net` : undefined),
          mentions: targetMentionJids,
          isGroup: true,
        },
        resolvedWorkspaceId
      );
    } catch (aiErr) {
      console.error('[WA-Worker] Erreur dispatch IA pour groupe:', aiErr);
    }
  }
}
