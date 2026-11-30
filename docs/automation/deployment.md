# Guide de Déploiement en Production

## Architecture VPS
- **Hôte** : VPS Ubuntu Linux (`169.58.183.37`).
- **Conteneurs Docker** :
  - `innoica-web` : Port interne 3050 (Next.js App Router).
  - `innoica-ai-runtime` : Port interne 4002 (Fastify ReAct Engine).
  - `innoica-whatsapp-worker` : Port interne 4001 (Baileys WhatsApp Worker).
  - `innoica-redis` : Port 6379 (File d'attente et cache).

## Reverse Proxy Nginx
- Hôte virtuel : `/etc/nginx/sites-available/innoica.cbservices.services`
- Proxy pass vers `http://127.0.0.1:3050` avec support WebSockets.
- Certificat SSL Let's Encrypt automatique via Certbot.
