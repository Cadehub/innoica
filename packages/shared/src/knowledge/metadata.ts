// ====================================================================
// INNOICA WhatsApp Agents v2.2 — Knowledge Scoping & Metadata Utilities
// ====================================================================

import type {
  KnowledgeScope,
  KnowledgePurpose,
  KnowledgeMetadata,
} from '../types/index';

export type { KnowledgeScope, KnowledgePurpose, KnowledgeMetadata };

export const DEFAULT_KNOWLEDGE_METADATA: KnowledgeMetadata = {
  scope: 'all',
  targetGroupJids: [],
  purpose: 'general',
  usageContext: '',
};

const META_PREFIX = '<!-- INNOICA_METADATA:';
const META_SUFFIX = ' -->';

/**
 * Sérialise les métadonnées dans un bloc d'en-tête HTML invisible pour LLM/Markdown.
 */
export function serializeKnowledgeMetadata(
  content: string,
  meta?: Partial<KnowledgeMetadata>
): string {
  if (!meta) return content;

  const resolvedMeta: KnowledgeMetadata = {
    scope: meta.scope || 'all',
    targetGroupJids: Array.isArray(meta.targetGroupJids) ? meta.targetGroupJids : [],
    purpose: meta.purpose || 'general',
    usageContext: (meta.usageContext || '').trim(),
  };

  if (
    resolvedMeta.scope === 'all' &&
    resolvedMeta.targetGroupJids.length === 0 &&
    resolvedMeta.purpose === 'general' &&
    !resolvedMeta.usageContext
  ) {
    return content;
  }

  const jsonStr = JSON.stringify(resolvedMeta);
  return `${META_PREFIX}${jsonStr}${META_SUFFIX}\n${content}`;
}

export interface ParsedKnowledgeMetadata extends KnowledgeMetadata {
  cleanContent: string;
  content: string;
  metadata: KnowledgeMetadata;
}

/**
 * Extrait les métadonnées de l'en-tête d'un contenu textuel et renvoie le contenu nettoyé.
 */
export function parseKnowledgeMetadata(
  rawContent: string | null | undefined
): ParsedKnowledgeMetadata {
  if (!rawContent) {
    return {
      ...DEFAULT_KNOWLEDGE_METADATA,
      content: '',
      cleanContent: '',
      metadata: { ...DEFAULT_KNOWLEDGE_METADATA },
    };
  }

  const trimmed = rawContent.trimStart();
  if (trimmed.startsWith(META_PREFIX)) {
    const endIdx = trimmed.indexOf(META_SUFFIX);
    if (endIdx !== -1) {
      const jsonStr = trimmed.slice(META_PREFIX.length, endIdx);
      try {
        const parsed = JSON.parse(jsonStr);
        const metadata: KnowledgeMetadata = {
          scope: parsed.scope === 'groups' || parsed.scope === 'direct' ? parsed.scope : 'all',
          targetGroupJids: Array.isArray(parsed.targetGroupJids) ? parsed.targetGroupJids : [],
          purpose:
            parsed.purpose === 'group_management' ||
            parsed.purpose === 'training' ||
            parsed.purpose === 'deep_research'
              ? parsed.purpose
              : 'general',
          usageContext: typeof parsed.usageContext === 'string' ? parsed.usageContext.trim() : '',
        };
        const cleanContent = trimmed.slice(endIdx + META_SUFFIX.length).replace(/^\r?\n/, '');
        return {
          ...metadata,
          cleanContent,
          content: cleanContent,
          metadata,
        };
      } catch {
        // En cas de JSON corrompu, fallback gracieux
      }
    }
  }

  return {
    ...DEFAULT_KNOWLEDGE_METADATA,
    content: rawContent,
    cleanContent: rawContent,
    metadata: { ...DEFAULT_KNOWLEDGE_METADATA },
  };
}

/**
 * Détermine si un fragment de connaissance est autorisé à être injecté dans la conversation.
 */
export function isKnowledgeChunkAllowedForConversation(
  meta: Partial<KnowledgeMetadata> | null | undefined,
  isGroup: boolean,
  groupJid?: string | null
): boolean {
  if (!meta) return true;
  if (!isGroup) {
    return meta.scope !== 'groups';
  }

  if (meta.scope === 'direct') {
    return false;
  }

  if (meta.scope === 'groups') {
    if (meta.targetGroupJids && meta.targetGroupJids.length > 0) {
      if (!groupJid) return false;
      const cleanGroupJid = groupJid.replace(/:\d+@/, '@');
      return meta.targetGroupJids.some((jid) => {
        const cleanTarget = jid.replace(/:\d+@/, '');
        return cleanTarget === cleanGroupJid;
      });
    }
    return true;
  }

  return true;
}
