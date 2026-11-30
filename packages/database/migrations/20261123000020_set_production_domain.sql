-- Update official production domain from agents.innoica.com to innoica.cbservices.services
UPDATE public.app_commercial_settings
SET official_domain = 'innoica.cbservices.services',
    watermark_template_fr = 'Cet assistant fonctionne avec Innoica Agent Studio. Créez votre propre agent WhatsApp : {url}',
    watermark_template_en = 'Powered by Innoica Agent Studio. Create your own WhatsApp agent: {url}',
    updated_at = NOW()
WHERE id = 'default';
