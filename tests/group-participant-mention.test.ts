import { describe, it, expect, vi } from 'vitest';
import { WhatsAppMessageHandler } from '../services/whatsapp-worker/src/handlers/message-handler.js';
import { applyPlanWatermark, buildWatermarkText, resolveOfficialAppUrl } from '../packages/shared/src/constants/index.js';

describe('Group Participant Mention & Production Domain Verification', () => {
  it('1. OFFICIAL DOMAIN: Free plan watermark strictly uses https://innoica.cbservices.services', () => {
    const url = resolveOfficialAppUrl();
    expect(url).toBe('https://innoica.cbservices.services');

    const watermark = buildWatermarkText({ language: 'fr' });
    expect(watermark).toContain('https://innoica.cbservices.services');
    expect(watermark).not.toContain('agents.innoica.com');

    const brandedReply = applyPlanWatermark('Bonjour, comment puis-je vous aider ?', {
      hasWatermark: true,
      language: 'fr',
    });
    expect(brandedReply).toContain('https://innoica.cbservices.services');
    expect(brandedReply).not.toContain('agents.innoica.com');
  });

  it('2. GROUP MODERATION LINK: does NOT mention 15-digit LID and uses real phone or pushName', async () => {
    let sentMessageText = '';
    let sentOptions: any = null;

    const mockSender = vi.fn().mockImplementation(async (agentId, toPhone, text, options) => {
      sentMessageText = text;
      sentOptions = options;
      return { messageId: 'SENT_123' };
    });

    const mockDeleter = vi.fn().mockResolvedValue(true);

    const handler = new WhatsAppMessageHandler('http://localhost:4002', {
      messageSender: mockSender,
      messageDeleter: mockDeleter,
      groupMetadataFetcher: async () => ({
        participants: [
          {
            id: '237695923604@s.whatsapp.net',
            lid: '119018576986173@lid',
            admin: null,
          },
        ],
      }),
    });

    const groupConfig: any = {
      is_active: true,
      group_jid: '120363000000000000@g.us',
      group_name: 'Communauté Innoica',
      feature_moderation: true,
      feature_anti_link: true,
      moderation_rules: {
        block_unauthorized_links: true,
      },
      allowed_link_senders: [],
    };

    (handler as any).supabase = {
      rpc: vi.fn().mockImplementation(async (method: string) => {
        if (method === 'worker_get_group_config') {
          return { data: groupConfig, error: null };
        }
        return { data: { warning_count: 1 }, error: null };
      }),
    };

    const fakeLidMsg: any = {
      key: {
        id: 'MSG_LID_LINK_001',
        remoteJid: '120363000000000000@g.us',
        participant: '119018576986173@lid',
        fromMe: false,
      },
      message: {
        conversation: 'Regardez notre nouveau site: https://spam-link.xyz/promo',
      },
      pushName: 'Alex Dev',
    };

    await (handler as any).handleIncomingGroupMessage('test-agent-id', '120363000000000000@g.us', fakeLidMsg);

    expect(mockDeleter).toHaveBeenCalledWith('test-agent-id', '120363000000000000@g.us', fakeLidMsg.key);
    expect(sentMessageText).toBeTruthy();
    expect(sentMessageText).not.toContain('@119018576986173');
    expect(sentMessageText).toContain('@237695923604');
    expect(sentMessageText).toContain('le partage de liens non autorisés est strictement interdit');
    expect(sentOptions?.mentions).toContain('119018576986173@lid');
    expect(sentOptions?.mentions).toContain('237695923604@s.whatsapp.net');
    expect(sentOptions?.quotedMessageId).toBe('MSG_LID_LINK_001');
  });

  it('3. PRIVACY LID WITHOUT PHONE: uses pushName or fallback, never raw LID digits', async () => {
    let sentMessageText = '';
    let sentOptions: any = null;

    const mockSender = vi.fn().mockImplementation(async (agentId, toPhone, text, options) => {
      sentMessageText = text;
      sentOptions = options;
      return { messageId: 'SENT_456' };
    });

    const handler = new WhatsAppMessageHandler('http://localhost:4002', {
      messageSender: mockSender,
      messageDeleter: vi.fn().mockResolvedValue(true),
      groupMetadataFetcher: async () => ({
        participants: [],
      }),
    });

    const groupConfig: any = {
      is_active: true,
      group_jid: '120363000000000000@g.us',
      group_name: 'Communauté Innoica',
      feature_moderation: true,
      moderation_rules: {
        block_commercial_ads: true,
      },
    };

    (handler as any).supabase = {
      rpc: vi.fn().mockImplementation(async (method: string) => {
        if (method === 'worker_get_group_config') {
          return { data: groupConfig, error: null };
        }
        return { data: { warning_count: 1 }, error: null };
      }),
    };

    const privateLidMsg: any = {
      key: {
        id: 'MSG_LID_SPAM_002',
        remoteJid: '120363000000000000@g.us',
        participant: '119018576986173@lid',
        fromMe: false,
      },
      message: {
        conversation: 'Opportunité unique gagnez de l’argent immédiatement rejoignez mon canal',
      },
      pushName: 'Cameroon Crypto',
    };

    await (handler as any).handleIncomingGroupMessage('test-agent-id', '120363000000000000@g.us', privateLidMsg);

    expect(sentMessageText).not.toContain('@119018576986173');
    expect(sentMessageText).toContain('@Cameroon Crypto');
    expect(sentMessageText).toContain('les promotions commerciales et démarchages non autorisés sont interdits');
    expect(sentOptions?.mentions).toContain('119018576986173@lid');
  });
});
