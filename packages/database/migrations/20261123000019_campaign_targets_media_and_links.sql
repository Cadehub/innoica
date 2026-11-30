-- ====================================================================
-- INNOICA WhatsApp Agents v2.2 — Broadcast Campaigns Target Extensions
-- Supports specific contacts, WhatsApp groups, media uploads and links
-- Migration: 20261123000019
-- ====================================================================

ALTER TABLE public.broadcast_campaigns
    ADD COLUMN IF NOT EXISTS target_contact_ids UUID[] NOT NULL DEFAULT '{}'::uuid[],
    ADD COLUMN IF NOT EXISTS target_group_jids TEXT[] NOT NULL DEFAULT '{}'::text[],
    ADD COLUMN IF NOT EXISTS associated_link TEXT DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS file_name TEXT DEFAULT NULL;

COMMENT ON COLUMN public.broadcast_campaigns.target_contact_ids IS 'Explicitly selected contact IDs for custom audience';
COMMENT ON COLUMN public.broadcast_campaigns.target_group_jids IS 'Explicitly selected WhatsApp group JIDs for group broadcast';
COMMENT ON COLUMN public.broadcast_campaigns.associated_link IS 'Associated URL / CTA link included in the broadcast';
COMMENT ON COLUMN public.broadcast_campaigns.file_name IS 'Original file name for attached media document or image';