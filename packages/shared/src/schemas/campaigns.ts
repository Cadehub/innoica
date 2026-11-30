// ====================================================================
// INNOICA WhatsApp Agents v2.2 — Broadcast Campaigns & Template Schemas
// ====================================================================

import { z } from 'zod';

export const messageTemplateSchema = z.object({
  title: z.string().trim().min(2, 'Le titre doit comporter au moins 2 caractères').max(100),
  content: z.string().trim().min(5, 'Le contenu doit comporter au moins 5 caractères').max(4000),
  variables: z.array(z.string()).default([]),
});

export const broadcastCampaignCreateSchema = z.object({
  agentId: z.string().uuid("ID d'agent invalide"),
  name: z.string().trim().min(2, 'Le nom de la campagne doit comporter au moins 2 caractères').max(100),
  messageTemplate: z.string().trim().min(5, 'Le message doit comporter au moins 5 caractères').max(4000),
  mediaUrl: z.string().optional().nullable(),
  mediaType: z.enum(['image', 'document']).optional().nullable(),
  fileName: z.string().optional().nullable(),
  associatedLink: z.string().optional().nullable(),
  targetType: z.enum(['all_contacts', 'tag_filter', 'custom_selection', 'groups']).default('all_contacts'),
  targetTagIds: z.array(z.string().uuid()).default([]),
  targetContactIds: z.array(z.string().uuid()).default([]),
  targetGroupJids: z.array(z.string()).default([]),
  customRecipients: z.array(z.string()).optional(),
  delaySeconds: z.number().int().min(2).max(120).default(10),
  scheduledAt: z.string().datetime().optional().nullable(),
});

export const tagCreateSchema = z.object({
  name: z.string().trim().min(1, 'Le nom du tag ne peut pas être vide').max(50),
  color: z.string().regex(/^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/, 'Couleur hexadécimale invalide').default('#3b82f6'),
});

export const quotedMessageSchema = z.object({
  quotedMessageId: z.string().min(1),
  quotedContent: z.string().optional(),
  quotedSender: z.string().optional(),
});

/**
 * Helper to render broadcast message templates with variables and fallbacks.
 * Supported formats: {nom}, {nom|Cher client}, {entreprise}, {date}
 */
export function renderTemplateText(
  template: string,
  vars: { name?: string | null; company?: string | null; date?: string | null }
): string {
  let result = template;
  const nowStr = vars.date || new Date().toLocaleDateString('fr-FR', { timeZone: 'Africa/Douala' });

  // Handle {nom|fallback} or {nom}
  result = result.replace(/\{nom(?:\|([^}]+))?\}/gi, (_, fallback) => {
    return vars.name?.trim() || fallback?.trim() || 'Cher client';
  });

  // Handle {entreprise|fallback} or {entreprise}
  result = result.replace(/\{entreprise(?:\|([^}]+))?\}/gi, (_, fallback) => {
    return vars.company?.trim() || fallback?.trim() || 'votre structure';
  });

  // Handle {date|fallback} or {date}
  result = result.replace(/\{date(?:\|([^}]+))?\}/gi, (_, fallback) => {
    return nowStr || fallback?.trim() || 'ce jour';
  });

  return result;
}

