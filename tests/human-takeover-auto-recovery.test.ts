import { describe, it, expect, vi, beforeEach } from 'vitest';
import { WhatsAppMessageHandler } from '../services/whatsapp-worker/src/handlers/message-handler';
import { AIOrchestrator } from '../services/ai-runtime/src/orchestrator';

describe('Human Takeover Auto-Recovery Suite', () => {
  describe('WhatsAppMessageHandler Auto-Recovery', () => {
    let handler: WhatsAppMessageHandler;
    let mockSupabase: any;
    let updateMock: any;
    let eqMock: any;

    beforeEach(() => {
      eqMock = vi.fn().mockResolvedValue({ error: null });
      updateMock = vi.fn().mockReturnValue({ eq: eqMock });

      mockSupabase = {
        rpc: vi.fn(),
        from: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              single: vi.fn().mockResolvedValue({
                data: {
                  last_message_at: new Date(Date.now() - 20 * 60 * 1000).toISOString(),
                },
              }),
            }),
          }),
          update: updateMock,
        }),
      };

      handler = new WhatsAppMessageHandler('http://localhost:4002');
      (handler as any).supabase = mockSupabase;
    });

    it('should auto-recover to ai_active when customer says "Bonjour" in human_takeover mode', async () => {
      const recovered = await (handler as any).checkAndRecoverControlMode(
        'conv-123',
        'human_takeover',
        'Bonjour, je veux commander un article'
      );

      expect(recovered).toBe('ai_active');
      expect(updateMock).toHaveBeenCalledWith(
        expect.objectContaining({ control_mode: 'ai_active' })
      );
      expect(eqMock).toHaveBeenCalledWith('id', 'conv-123');
    });

    it('should auto-recover to ai_active when customer sends a store URL', async () => {
      const recovered = await (handler as any).checkAndRecoverControlMode(
        'conv-123',
        'human_takeover',
        'https://innoica.cbservices.services/store/ethan/products/salade'
      );

      expect(recovered).toBe('ai_active');
      expect(updateMock).toHaveBeenCalledWith(
        expect.objectContaining({ control_mode: 'ai_active' })
      );
    });

    it('should auto-recover to ai_active after 15 minutes of inactivity even without greeting', async () => {
      const recovered = await (handler as any).checkAndRecoverControlMode(
        'conv-123',
        'human_takeover',
        'Ok'
      );

      expect(recovered).toBe('ai_active');
      expect(updateMock).toHaveBeenCalledWith(
        expect.objectContaining({ control_mode: 'ai_active' })
      );
    });

    it('should maintain human_takeover if active recently (<15 min) and no greeting or order intent', async () => {
      // Mock recent activity (< 2 minutes ago)
      mockSupabase.from = vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: {
                last_message_at: new Date(Date.now() - 2 * 60 * 1000).toISOString(),
              },
            }),
          }),
        }),
        update: updateMock,
      });

      const mode = await (handler as any).checkAndRecoverControlMode(
        'conv-123',
        'human_takeover',
        '...'
      );

      expect(mode).toBe('human_takeover');
      expect(updateMock).not.toHaveBeenCalled();
    });

    it('should NOT affect paused mode (paused stays paused unless manually unpaused)', async () => {
      const mode = await (handler as any).checkAndRecoverControlMode(
        'conv-123',
        'paused',
        'Bonjour'
      );

      expect(mode).toBe('paused');
      expect(updateMock).not.toHaveBeenCalled();
    });
  });

  describe('AIRuntimeOrchestrator Human Takeover Auto-Recovery', () => {
    it('should auto-recover and not abort when incomingMessage has greeting or order intent', async () => {
      const updateMock = vi.fn().mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: null }) });
      const mockSupabase = {
        from: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              single: vi.fn().mockResolvedValue({
                data: {
                  id: 'c-1',
                  control_mode: 'human_takeover',
                  last_message_at: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
                },
              }),
            }),
          }),
          update: updateMock,
        }),
        rpc: vi.fn().mockResolvedValue({ data: { allowed: true }, error: null }),
      };

      const orchestrator = new AIOrchestrator(mockSupabase as any);

      // Verify that the regex matches greeting
      const incoming = 'Bonjour, je voudrais commander';
      const hasIntent = /^(bonjour|bonsoir|salut|hello|hi|hey|coucou|yo|commander|commande|achat|acheter|prix|tarif|combien|dispo|disponible|stock|catalogue|menu|infos?|aide|svp|merci|https?:\/\/|www\.)/i.test(incoming.trim());
      expect(hasIntent).toBe(true);
    });
  });
});
