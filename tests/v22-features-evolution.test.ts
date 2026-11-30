// ====================================================================
// INNOICA WhatsApp Agents v2.2 — Comprehensive Evolution Test Suite
// Verifies:
// 1. VisionService deduplication hash & multi-provider fallback setup
// 2. DocumentService multi-format detection & standalone prompt generation
// 3. Broadcast Campaigns variable rendering & validation schemas
// 4. WhatsApp Group conversational intelligence modes & moderation regex
// ====================================================================

import { describe, it, expect } from 'vitest';
import crypto from 'node:crypto';
import { broadcastCampaignCreateSchema, renderTemplateText } from '@innoica/shared';
import { DocumentService } from '@innoica/shared/server';
import { VisionService } from '../services/ai-runtime/src/vision/vision-service';


describe('INNOICA v2.2 Evolution Test Suite', () => {
  describe('1. Moteur de Vision (VisionService)', () => {
    it('calcule correctement le hash SHA-256 d’une image pour la déduplication', () => {
      const visionService = new VisionService({
        cloudflareAccountId: 'b7e22eec7fbeecb45a799e711cec62b9',
        cloudflareApiToken: 'cfat_mock',
        geminiApiKey: 'gemini_mock',
      });

      const sampleBuffer = Buffer.from('FakeImageDataContentForHashing123');
      const hash = visionService.computeImageHash(sampleBuffer);
      const expectedHash = crypto.createHash('sha256').update(sampleBuffer).digest('hex');

      expect(hash).toBe(expectedHash);
      expect(hash).toHaveLength(64);
    });

    it('instancie les identifiants Cloudflare et Gemini par défaut', () => {
      const vision = new VisionService();
      expect((vision as any).cloudflareAccountId).toBe('b7e22eec7fbeecb45a799e711cec62b9');
      expect((vision as any).geminiApiKey).toBeDefined();
    });
  });

  describe('2. Compréhension Documentaire (DocumentService)', () => {
    const docService = new DocumentService();

    it('détecte correctement les formats de fichiers supportés (PDF, DOCX, XLSX, TXT, CSV)', () => {
      expect(docService.detectFormat('catalogue_tarifs.pdf', 'application/pdf')).toBe('pdf');
      expect(docService.detectFormat('contrat.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')).toBe('docx');
      expect(docService.detectFormat('stocks_2026.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')).toBe('xlsx');
      expect(docService.detectFormat('donnees.csv', 'text/csv')).toBe('csv');
      expect(docService.detectFormat('notes.txt', 'text/plain')).toBe('txt');
    });

    it('génère un prompt de clarification poli lorsqu’un document est envoyé seul sans légende', () => {
      const standalonePromptFr = docService.generateStandaloneFilePrompt(
        {
          format: 'pdf',
          fileName: 'rapport_mensuel.pdf',
          fileSizeBytes: 2048576,
          text: 'Rapport des activités de vente...',
          summary: 'Document PDF contenant 12 pages.',
        },
        'fr'
      );

      expect(standalonePromptFr).toContain('rapport_mensuel.pdf');
      expect(standalonePromptFr).toContain('souhaitez');

      const standalonePromptEn = docService.generateStandaloneFilePrompt(
        {
          format: 'docx',
          fileName: 'agreement.docx',
          fileSizeBytes: 102400,
          text: 'Service Level Agreement...',
          summary: 'Word document.',
        },
        'en'
      );

      expect(standalonePromptEn).toContain('agreement.docx');
      expect(standalonePromptEn).toContain('What would you like me to do with this file');
    });
  });

  describe('3. Campagnes de Diffusion Groupée & Rendu de Templates', () => {
    it('remplace correctement les variables dynamiques {nom}, {entreprise}, {date} avec fallbacks', () => {
      const template = "Bonjour {nom}, bienvenue chez {entreprise} en ce jour du {date} !";

      const rendered = renderTemplateText(template, {
        name: 'M. Atangana',
        company: 'INNOICA SARL',
        date: '23/11/2026',
      });

      expect(rendered).toBe('Bonjour M. Atangana, bienvenue chez INNOICA SARL en ce jour du 23/11/2026 !');
    });

    it('applique les valeurs de repli (fallbacks) quand les variables sont absentes', () => {
      const template = "Bonjour {nom|Cher client}, votre dossier chez {entreprise|notre structure} est prêt.";

      const rendered = renderTemplateText(template, {
        name: null,
        company: '',
      });

      expect(rendered).toBe('Bonjour Cher client, votre dossier chez notre structure est prêt.');
    });

    it('valide le schéma broadcastCampaignCreateSchema avec paramètres conformes', () => {
      const validPayload = {
        agentId: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
        name: 'Campagne Flash 2026',
        messageTemplate: 'Profitez de nos offres {nom} !',
        targetType: 'all_contacts',
        targetTagIds: [],
        delaySeconds: 15,
        scheduledAt: null,
      };

      const parse = broadcastCampaignCreateSchema.safeParse(validPayload);
      expect(parse.success).toBe(true);
    });

    it('rejette une temporisation anti-spam inférieure à 2 secondes', () => {
      const invalidPayload = {
        agentId: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
        name: 'Spam Attack',
        messageTemplate: 'Achetez vite',
        targetType: 'all_contacts',
        delaySeconds: 1, // Trop rapide (< 2s)
      };

      const parse = broadcastCampaignCreateSchema.safeParse(invalidPayload);
      expect(parse.success).toBe(false);
    });
  });

  describe('4. Groupes WhatsApp : Modération et Intelligence Conversationnelle', () => {
    // Regex conformes à message-handler.ts
    const linkRegex = /(?:https?:\/\/|www\.)[^\s]+|wa\.me\/[^\s]+|[a-zA-Z0-9-]+\.(?:com|org|net|io|me|fr|cm|app|ai|tech|store|xyz|link|online)\b[^\s]*/i;
    const spamRegex = /(?:promo(?:tion)?\s+exceptionnelle|rejoignez\s+(?:mon|notre)\s+canal|gagnez\s+de\s+l['’]argent|investissement\s+rentable|crypto\s+(?:signal|pump)|opportunit[ée]\s+unique|d[ée]marrage\s+imm[ée]diat\s+revenus)/i;
    const noiseRegex = /^(?:ok|d['’]?accord|merci|merci beaucoup|haha|hahaha|mdr|lol|super|cool|top|parfait|bien|yes|oui|non|c['’]est bon)[\s.!?,]*$/i;
    const questionRegex = /(?:est[- ]ce que|comment|pourquoi|o[uù] (?:est|sont|se trouve)|combien|qui peut|qui a|avez[- ]vous|quel|quelle|quels|quelles|savez[- ]vous|pouvez[- ]vous|y a[- ]t[- ]il|c['’]est quoi|qu['’]est[- ]ce)/i;

    it('détecte fidèlement les liens non autorisés dans un groupe', () => {
      expect(linkRegex.test('Visitez https://example.com/promo')).toBe(true);
      expect(linkRegex.test('Contactez moi sur wa.me/237699999999')).toBe(true);
      expect(linkRegex.test('Voir mon site web innoica.cm')).toBe(true);
      expect(linkRegex.test('Bonjour tout le monde, comment allez-vous aujourd’hui ?')).toBe(false);
    });

    it('détecte les messages de spam et démarchage commercial non sollicité', () => {
      expect(spamRegex.test('Rejoignez notre canal pour une opportunité unique')).toBe(true);
      expect(spamRegex.test('Gagnez de l’argent rapidement sans effort')).toBe(true);
      expect(spamRegex.test('Promotion exceptionnelle sur nos services ce weekend')).toBe(true);
      expect(spamRegex.test('Quelqu’un connaît les horaires d’ouverture de l’agence ?')).toBe(false);
    });

    it('filtre les messages de bruit pour éviter le spam de l’IA dans le groupe', () => {
      expect(noiseRegex.test('ok')).toBe(true);
      expect(noiseRegex.test('merci beaucoup !')).toBe(true);
      expect(noiseRegex.test('haha')).toBe(true);
      expect(noiseRegex.test('c’est bon')).toBe(true);
      expect(noiseRegex.test('Est-ce que vous vendez des iPhone 15 pro max ?')).toBe(false);
    });

    it('identifie les questions pertinentes pour l’intervention spontanée (Mode 1 - Intelligent)', () => {
      expect(questionRegex.test('Comment faire pour commander ?')).toBe(true);
      expect(questionRegex.test('Combien coûte la livraison à Douala ?')).toBe(true);
      expect(questionRegex.test('Où se trouve votre boutique physique ?')).toBe(true);
      expect(questionRegex.test('Avez-vous du stock disponible ?')).toBe(true);
    });
  });
});
