// ====================================================================
// INNOICA WhatsApp Agents v2.2 — Quoted Replies, Group Knowledge Isolation & Anti-Slop Tests
// ====================================================================

import { describe, it, expect, vi } from 'vitest';

describe('WhatsApp Quoted Replies & Group Intelligence', () => {
  describe('1. Filtrage Anti-Bavardage & Salutations en Groupe', () => {
    const isCasualGreeting = (text: string) => {
      const lower = text.trim().toLowerCase();
      return /^(?:bonjour|bonsoir|salut|hello|hi|hey|coucou|yo|bjr|bsr)(?:\s+(?:tout le monde|à tous|a tous|le groupe|les amis|l['’]équipe|la famille))?[\s.!?,]*$/i.test(lower);
    };

    it('ignore les salutations générales sans question dans un groupe', () => {
      expect(isCasualGreeting('Bonjour')).toBe(true);
      expect(isCasualGreeting('salut tout le monde !')).toBe(true);
      expect(isCasualGreeting('bonsoir à tous')).toBe(true);
      expect(isCasualGreeting('Hello les amis')).toBe(true);
      expect(isCasualGreeting('coucou')).toBe(true);
      expect(isCasualGreeting('yo !')).toBe(true);
    });

    it('ne bloque PAS une salutation accompagnée d’une vraie question', () => {
      expect(isCasualGreeting('Bonjour, quels sont vos tarifs ?')).toBe(false);
      expect(isCasualGreeting('Salut, vous vendez des ordinateurs ?')).toBe(false);
      expect(isCasualGreeting('Hello, à quelle heure ouvrez-vous ?')).toBe(false);
    });
  });

  describe('2. Construction des Citations Baileys (Quoted Message) & Mentions', () => {
    it('génère un objet quoted avec remoteJid, id, participant et fromMe=false', () => {
      const jid = '123456789-987654321@g.us';
      const quotedMessageId = '3EB0123456789ABC';
      const participant = '+237695923604';

      const quotedKey: any = {
        remoteJid: jid,
        id: quotedMessageId,
        fromMe: false,
      };
      if (participant) {
        quotedKey.participant = participant.includes('@')
          ? participant
          : `${participant.replace(/\D/g, '')}@s.whatsapp.net`;
      }

      expect(quotedKey.remoteJid).toBe('123456789-987654321@g.us');
      expect(quotedKey.id).toBe('3EB0123456789ABC');
      expect(quotedKey.participant).toBe('237695923604@s.whatsapp.net');
      expect(quotedKey.fromMe).toBe(false);
    });

    it('extrait automatiquement les mentions de membres depuis le texte et la liste', () => {
      const text = 'Bonjour @237695923604 et @237670000000, voici la réponse.';
      const explicitMentions = ['237699999999@s.whatsapp.net'];

      const mentionsSet = new Set<string>();
      if (explicitMentions && Array.isArray(explicitMentions)) {
        for (const m of explicitMentions) {
          if (m) {
            const cleanM = m.includes('@') ? m : `${m.replace(/\D/g, '')}@s.whatsapp.net`;
            mentionsSet.add(cleanM);
          }
        }
      }
      const tagMatches = text.match(/@(\d{7,16})/g);
      if (tagMatches) {
        for (const tag of tagMatches) {
          const phone = tag.replace('@', '');
          mentionsSet.add(`${phone}@s.whatsapp.net`);
        }
      }

      const mentions = Array.from(mentionsSet);
      expect(mentions).toContain('237695923604@s.whatsapp.net');
      expect(mentions).toContain('237670000000@s.whatsapp.net');
      expect(mentions).toContain('237699999999@s.whatsapp.net');
      expect(mentions).toHaveLength(3);
    });
  });

  describe('3. Garde-fou [NO_REPLY] pour l’isolation des connaissances', () => {
    it('détecte [NO_REPLY] et empêche tout envoi sortant sur WhatsApp', () => {
      const llmOutput = '  [NO_REPLY]  ';
      const isNoReply = llmOutput.includes('[NO_REPLY]');
      expect(isNoReply).toBe(true);

      const releaseQuotaMock = vi.fn();
      const sendWhatsAppMock = vi.fn();

      if (isNoReply) {
        releaseQuotaMock('idemp_key', 'group_unrelated_no_reply');
      } else {
        sendWhatsAppMock();
      }

      expect(releaseQuotaMock).toHaveBeenCalledWith('idemp_key', 'group_unrelated_no_reply');
      expect(sendWhatsAppMock).not.toHaveBeenCalled();
    });

    it('autorise les réponses légitimes contenant des informations réelles', () => {
      const llmOutput = '@237695923604 Bonjour, notre plan Pro est à 7 800 FCFA/mois.';
      const isNoReply = llmOutput.includes('[NO_REPLY]');
      expect(isNoReply).toBe(false);
    });
  });

  describe('4. Commandes Slash Groupe /boost et /goal', () => {
    const isSlashCommand = (text: string) =>
      /^\/(?:boost|goal|aide|help|services?|menu|catalogue|tarifs?|infos?|contact)\b/i.test(text.trim());
    const hasBoostOrGoal = (text: string) =>
      /\b\/(?:boost|goal)\b/i.test(text.trim()) || /\b(?:boost|goal)\b/i.test(text.toLowerCase());

    it('détecte correctement les commandes /boost et /goal', () => {
      expect(isSlashCommand('/boost')).toBe(true);
      expect(isSlashCommand('/boost promo')).toBe(true);
      expect(isSlashCommand('/goal')).toBe(true);
      expect(isSlashCommand('/goal objectif')).toBe(true);
      expect(hasBoostOrGoal('Donne moi un boost')).toBe(true);
      expect(hasBoostOrGoal('Quel est votre goal ?')).toBe(true);
      expect(isSlashCommand('bonjour tout le monde')).toBe(false);
    });

    it('substitue le [NO_REPLY] par une réponse de valeur lors d’une commande explicite /boost ou /goal', () => {
      const handleNoReply = (incomingMessage: string, llmOutput: string) => {
        if (!llmOutput.includes('[NO_REPLY]')) return llmOutput;
        const isExplicitCommand = /\b\/(?:boost|goal|aide|help|services?|menu|catalogue|tarifs?)\b/i.test(incomingMessage) ||
          /\b(?:boost|goal)\b/i.test(incomingMessage);
        if (isExplicitCommand) {
          if (/boost/i.test(incomingMessage)) {
            return "Donnez un véritable coup de boost à votre activité et à vos ventes grâce à nos solutions digitales et agents WhatsApp intelligents opérationnels 24h/24 ! Contactez-nous pour propulser vos résultats.";
          } else {
            return "Notre objectif : automatiser votre relation client, traiter instantanément vos commandes et garantir une présence professionnelle 24h/24 sur WhatsApp pour maximiser votre réussite.";
          }
        }
        return '[NO_REPLY]';
      };

      expect(handleNoReply('/boost', '[NO_REPLY]')).toContain('coup de boost');
      expect(handleNoReply('/goal', '[NO_REPLY]')).toContain('Notre objectif');
      expect(handleNoReply('blabla hors sujet', '[NO_REPLY]')).toBe('[NO_REPLY]');
    });

    it('bloque strictement tout envoi ou notification vers le numéro en pause (+23794896031)', () => {
      const isPausedNumber = (target: string) => target.includes('23794896031');
      expect(isPausedNumber('+23794896031')).toBe(true);
      expect(isPausedNumber('23794896031@s.whatsapp.net')).toBe(true);
      expect(isPausedNumber('+237692265718')).toBe(false);
      expect(isPausedNumber('+237654016097')).toBe(false);
    });

    it('détecte correctement les commandes de groupe même pour un message fromMe du propriétaire', () => {
      const canProcessGroupMessage = (isFromMe: boolean, text: string) => {
        const isSlash = /^\/(?:boost|goal|aide|help|services?|menu|catalogue|tarifs?|infos?|contact)\b/i.test(text.trim());
        const hasBoostGoal = /\b\/(?:boost|goal)\b/i.test(text.trim()) || /\b(?:boost|goal)\b/i.test(text.toLowerCase());
        if (isFromMe && !isSlash && !hasBoostGoal) {
          return false;
        }
        return true;
      };

      expect(canProcessGroupMessage(true, '/boost')).toBe(true);
      expect(canProcessGroupMessage(true, '/goal')).toBe(true);
      expect(canProcessGroupMessage(true, 'salut les gars')).toBe(false);
      expect(canProcessGroupMessage(false, 'salut les gars')).toBe(true);
    });
  });
});
