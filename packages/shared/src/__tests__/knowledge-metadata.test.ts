import { describe, it, expect } from 'vitest';
import {
  serializeKnowledgeMetadata,
  parseKnowledgeMetadata,
  isKnowledgeChunkAllowedForConversation,
} from '../knowledge/metadata';

describe('Knowledge Metadata & Scoping Engine', () => {
  it('should serialize metadata into an invisible comment header and parse it cleanly', () => {
    const raw = 'Ceci est le contenu officiel de formation Innoica.';
    const meta = {
      scope: 'groups' as const,
      targetGroupJids: ['12036304@g.us'],
      purpose: 'training' as const,
      usageContext: 'Utiliser pour former les nouveaux inscrits sur le module 1.',
    };

    const serialized = serializeKnowledgeMetadata(raw, meta);
    expect(serialized).toContain('<!-- INNOICA_METADATA:');
    expect(serialized).toContain('Ceci est le contenu officiel');

    const parsed = parseKnowledgeMetadata(serialized);
    expect(parsed.scope).toBe('groups');
    expect(parsed.targetGroupJids).toEqual(['12036304@g.us']);
    expect(parsed.purpose).toBe('training');
    expect(parsed.usageContext).toBe('Utiliser pour former les nouveaux inscrits sur le module 1.');
    expect(parsed.cleanContent).toBe(raw);
  });

  it('should fallback gracefully when no metadata header exists', () => {
    const raw = 'FAQ standard sans métadonnées.';
    const parsed = parseKnowledgeMetadata(raw);
    expect(parsed.scope).toBe('all');
    expect(parsed.targetGroupJids).toEqual([]);
    expect(parsed.purpose).toBe('general');
    expect(parsed.usageContext).toBe('');
    expect(parsed.cleanContent).toBe(raw);
  });

  it('strict isolation: should NEVER allow group documents in private 1-on-1 conversations', () => {
    const meta = { scope: 'groups' as const, targetGroupJids: [] };
    // Private chat (isGroup = false)
    expect(isKnowledgeChunkAllowedForConversation(meta, false, undefined)).toBe(false);
    expect(isKnowledgeChunkAllowedForConversation(meta, false, '237699112233@s.whatsapp.net')).toBe(false);
  });

  it('strict isolation: should NEVER allow private documents in WhatsApp groups', () => {
    const meta = { scope: 'direct' as const };
    // Group chat (isGroup = true)
    expect(isKnowledgeChunkAllowedForConversation(meta, true, '12036304@g.us')).toBe(false);
  });

  it('should allow global documents everywhere', () => {
    const meta = { scope: 'all' as const };
    expect(isKnowledgeChunkAllowedForConversation(meta, false)).toBe(true);
    expect(isKnowledgeChunkAllowedForConversation(meta, true, '12036304@g.us')).toBe(true);
  });

  it('should filter targeted groups accurately', () => {
    const meta = {
      scope: 'groups' as const,
      targetGroupJids: ['12036304@g.us', '12036305@g.us'],
    };

    // Allowed group
    expect(isKnowledgeChunkAllowedForConversation(meta, true, '12036304@g.us')).toBe(true);
    expect(isKnowledgeChunkAllowedForConversation(meta, true, '12036305@g.us')).toBe(true);

    // Unallowed group
    expect(isKnowledgeChunkAllowedForConversation(meta, true, '12036399@g.us')).toBe(false);
  });
});
