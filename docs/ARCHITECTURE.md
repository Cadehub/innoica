# Innoica Agent Studio — Architecture Technique

**Version :** 2.1  
**Monorepo :** `pnpm workspaces` + Node.js 24 + TypeScript strict  

---

## 1. Vue d'Ensemble du Système

```mermaid
flowchart TB
    subgraph ClientLayer ["Navigateur Client / Admin"]
        Browser["Application SaaS Next.js 15 (FR/EN)"]
    end

    subgraph WebApp ["apps/web (Next.js App Router)"]
        Pages["Pages SSG/SSR (Landing, Dashboard, Inbox WhatsApp Web)"]
        ApiRoutes["Routes API (/api/agents, /api/whatsapp, /api/knowledge, /api/subscription, /api/admin)"]
    end

    subgraph DataLayer ["Supabase (PostgreSQL 17 + Auth + Realtime)"]
        SupaAuth["Supabase Auth"]
        SupaDB[("PostgreSQL + RLS + RPC Quotas")]
        SupaRealtime["Supabase Realtime"]
    end

    subgraph Workers ["Microservices Node.js & Python"]
        WAWorker["services/whatsapp-worker\n(Fastify + Baileys Pairing Code, Port 4001)"]
        AIRuntime["services/ai-runtime\n(Fastify + BYOK + RAG + Watermark, Port 4002)"]
        IngestionWorker["services/ingestion-worker\n(Fastify + PDF/TXT/URL Anti-SSRF, Port 4003)"]
        SpeechWorker["services/speech-worker\n(FastAPI + faster-whisper INT8 CPU + PyAV, Port 4004)"]
    end

    subgraph External ["Services Externes"]
        WhatsAppNet["Réseau WhatsApp (Meta)"]
        AIProviders["Fournisseurs IA BYOK\n(Gemini, Groq, OpenRouter, OpenAI)"]
    end

    Browser <--> Pages
    Browser <--> ApiRoutes
    Browser <--> SupaRealtime
    Pages <--> SupaAuth
    ApiRoutes <--> SupaDB
    ApiRoutes <--> WAWorker
    ApiRoutes <--> AIRuntime
    WAWorker <--> WhatsAppNet
    WAWorker <--> SupaDB
    WAWorker -- "Audio (si plan payant actif)" --> SpeechWorker
    WAWorker -- "HTTP + WORKER_INTERNAL_SECRET" --> AIRuntime
    AIRuntime <--> SupaDB
    AIRuntime <--> AIProviders
    IngestionWorker <--> SupaDB
```

---

## 2. Découpage des Packages & Services

### 2.1 `packages/shared`
- **Entrée client (`@innoica/shared`) :** Types TypeScript (`WorkspaceQuotaSnapshot`, `PlanSlug`, etc.), `PLAN_CATALOG` (source de vérité Free/Starter), `APP_CONFIG`, `AI_PROVIDERS_CONFIG`, `applyPlanWatermark`, `sanitizeKnowledgeContent`, schémas Zod (`paymentDeclarationSchema`, `adminPaymentDecisionSchema`, etc.), utilitaires E.164 (`parseE164Phone`, `formatE164Phone`).
- **Entrée serveur (`@innoica/shared/server`) :**
  - `security/encryption.ts` : Chiffrement/déchiffrement AES-256-GCM des clés BYOK.
  - `security/ssrf.ts` : `safeFetchPublicUrl` avec validation DNS pré-vol et inspection à chaque redirection HTTP.
  - `knowledge/pdf.ts` : Validation signature `%PDF-` et limite 10 Mo + extraction texte PDF (`pdf-parse`).

### 2.2 `apps/web` (Port `3000`)
- Next.js 15.5 App Router + `next-intl` (`fr` défaut sans préfixe obligatoire, `en` sur `/en`).
- Routes API authentifiées via cookie SSR Supabase + `getActiveWorkspaceContext(supabase)`.
- Appels vers `services/whatsapp-worker` protégés par `WORKER_INTERNAL_SECRET`.

### 2.3 `services/whatsapp-worker` (Port `4001`)
- Gestionnaire de sockets Baileys multi-sessions (`sessions/<agentId>`).
- `printQRInTerminal: false` strictement imposé ; génération exclusive de Pairing Code (`sock.requestPairingCode`).
- Persistance et reconnexion automatique avec verrou de session (`isConnected` + verrou anti-reconnexion concurrente) et détection de conflits multi-connexions.
- Déduplication des messages entrants sur `wa_message_id` puis transfert authentifié vers `services/ai-runtime`.

### 2.4 `services/ai-runtime` (Port `4002`)
- Réception des événements messages depuis le WhatsApp Worker (`POST /api/generate-response`).
- **Séquence d'exécution stricte :**
  1. Vérification du mode de conversation (`control_mode === 'ai_active'`).
  2. Réservation atomique du quota via RPC `reserve_ai_reply_quota` (fuseau `Africa/Douala`).
  3. Récupération du contexte : prompt système + mémoire durable contact (`contact_memories`) + mémoire conversation (`conversation_memories`) + chunks RAG délimités par `<untrusted_knowledge>`.
  4. Déchiffrement BYOK en mémoire + appel au fournisseur IA.
  5. **Double vérification atomique Human Takeover** juste avant envoi WhatsApp ; en cas d'annulation ou d'échec, appel de `release_ai_reply_quota`.
  6. Application déterministe de la signature INNOICA via `applyPlanWatermark` selon `hasWatermark` du plan.
  7. Envoi via WhatsApp Worker + confirmation `confirm_ai_reply_quota` avec `wa_message_id`.

### 2.5 `services/ingestion-worker` (Port `4003`)
- Fastify (`bodyLimit: 15 Mo`), endpoints `/api/ingest/faq`, `/api/ingest/txt`, `/api/ingest/pdf`, `/api/ingest/url`.
- Respect des limites du plan (`max_knowledge_docs`, `allowed_knowledge_types`) et protection anti-SSRF stricte sur URL.

### 2.6 `services/speech-worker` (Port `4004`)
- Service Python FastAPI dédié à la transcription vocale locale (`faster-whisper 1.2.1` + `ctranslate2 4.8.1` INT8 CPU + `av 15.1.0` OGG/Opus en mémoire, sans `ffmpeg.exe` externe ni API payante).
- Endpoints `/health`, `/api/hardware-audit`, `/api/transcribe` protégés par `WORKER_INTERNAL_SECRET`.
- Décode OGG/Opus, MP3, WAV, MP4/M4A, FLAC, WebM en PCM 16 kHz mono après inspection binaire magic-bytes, vérifie la taille/durée/activité vocale, libère immédiatement les tampons en mémoire et ne journalise jamais d'audio ni de transcriptions.

---

## 3. Architecture des Évolutions v2.2 (Groupes, Vision, Documents, Inbox & Campagnes)

### 3.1 Intelligence Conversationnelle & Modération des Groupes WhatsApp
```
WhatsApp Group Message (@g.us)
  ├── 1. Modération Automatique
  │     ├── Anti-lien (Regex URL + Whitelist Admins/Senders) ──> Delete msg + Warning + Sanction progressive
  │     ├── Anti-spam commercial ──> Delete msg + Warning
  │     └── Inscription des infractions (`group_participant_infractions` & `group_moderation_logs`)
  ├── 2. Whitelist de Participants (`allowed_participants`)
  └── 3. Intelligence Conversationnelle
        ├── Mode Silencieux (`silent`) : Écoute passive, 0 intervention
        ├── Mode Sur Invitation (`invitation`) : Réponse uniquement sur mention ou citation directe
        └── Mode Intelligent (`intelligent`) : Analyse contextuelle, détection de questions/besoins d'aide,
              filtrage des bruits/dialogues privés, délai anti-flood minimum (25s)
```

### 3.2 Moteur de Vision Multi-Fournisseurs (`VisionService`)
- Architecture en cascade (`Fallback Pattern`) :
  1. Vérification du cache de déduplication (SHA-256 du buffer image, TTL 24 heures).
  2. Fournisseur principal : Cloudflare Workers AI (`@cf/meta/llama-3.2-11b-vision-instruct`).
  3. En cas d'indisponibilité ou d'erreur réseau : Fournisseur secondaire Google Gemini API (`gemini-2.5-flash-image` / `gemini-flash-latest`).
  4. Journalisation de l'empreinte et des tokens consommés dans `media_usage_logs` via la RPC `worker_log_media_usage`.
  5. Injection des directives anti-hallucination dans le prompt de l'agent.

### 3.3 Moteur de Compréhension Documentaire (`DocumentService`)
- Ingestion en flux mémoire sécurisée :
  - Parsing multi-formats sans dépendance système externe : PDF (`pdf-parse`), DOCX (`word/document.xml`), XLSX (`sharedStrings.xml`), TXT et CSV.
  - Limite de 10 Mo par document et troncature raisonnée à 100 000 caractères (~25k tokens).
  - Génération de prompt de clarification polie en cas d'envoi de document sans question d'accompagnement.

### 3.4 Inbox WhatsApp Unifiée & Système de Tags
- Réponses citées (`Quoted Messages`) : Transmission de `quoted_message_id`, `quoted_content` et `quoted_sender` via Baileys `contextInfo.stanzaId`. Affichage visuel dans le fil de discussion et bandeau de citation dans le compositeur.
- Organisation sans compromis de confidentialité :
  - `contact_tags` & `contact_tag_mappings` : Étiquetage instantané des contacts.
  - `message_tags` & `message_tag_mappings` : Étiquetage granulaire par message.
  - **Zéro note privée** pour préserver l'intégrité et la clarté des échanges.

### 3.5 Moteur de Campagnes de Diffusion Groupée (Broadcast Campaigns)
- Pipeline d'exécution par lots avec cadencement anti-blocage :
  - Découpage en éléments unitaires dans `broadcast_campaign_items`.
  - Exclusion automatique des numéros présents dans `opt_out_contacts`.
  - Rendu personnalisé à la volée des variables (`{nom}`, `{entreprise}`, `{date}`).
  - Temporisation paramétrable (`delay_seconds`) entre chaque message envoyé au worker WhatsApp.
  - Détection automatique de perte de connexion Baileys avec bascule en statut `paused` pour protéger la session.


