# Innoica Agent Studio — Spécification Produit

**Marque :** INNOICA  
**Produit :** Innoica Agent Studio  
**Slogan :** Turn Complexity Into Simplicity  
**Version :** 2.1  
**Marché cible initial :** Cameroun (étendu à l'international)  
**Devise :** XAF / FCFA  
**Fuseau horaire de référence :** `Africa/Douala`  
**Langues :** Français (défaut) et Anglais (`fr`, `en`)  

---

## 1. Vision & Positionnement

**Innoica Agent Studio** est une plateforme SaaS permettant aux entreprises (prioritaire au lancement : commerces, restaurants, prestataires, cabinets, PME) et aux particuliers de créer, configurer, connecter et superviser des agents IA autonomes sur WhatsApp.

### Règles Fondatrices Immutables
1. **Appairage Baileys par Pairing Code uniquement** (`XXXX-XXXX`) : aucun QR code n'est généré, affiché ou proposé en secours dans toute l'application.
2. **Modèle BYOK (Bring Your Own Key)** : le client connecte sa propre clé API (Google Gemini, Groq, OpenRouter, OpenAI) chiffrée en AES-256-GCM.
3. **Deux offres commerciales uniquement au lancement** : **Free** (0 FCFA) et **Starter** (5 000 FCFA/mois ou 54 000 FCFA/an). Aucune troisième offre (Pro, Business, Enterprise) ni système de Skills/Marketplace.
4. **Contrôle Humain prioritaire (Human Takeover)** : toute intervention manuelle bascule le fil en mode `human_takeover` et empêche l'agent IA de répondre de manière concurrente.

---

## 2. Catalogue d'Offres Officielles (Free & Starter)

| Caractéristique | Free | Starter |
|---|---|---|
| **Tarif mensuel** | **0 FCFA** | **5 000 FCFA / mois** |
| **Tarif annuel** | 0 FCFA | **54 000 FCFA / an** (`-10%` sur 60 000 FCFA, économie de **6 000 FCFA**) |
| **Agents WhatsApp max** | 1 agent | 2 agents |
| **Numéros WhatsApp max** | 1 numéro (Pairing Code) | 2 numéros (Pairing Code) |
| **Nouvelles conversations / jour** | **5 / jour** (`Africa/Douala`) | **Illimité côté plateforme** |
| **Réponses bot / conversation / jour** | **10 / conversation / jour** (`Africa/Douala`) | **Illimité côté plateforme** |
| **Rétention historique** | 7 jours | Étendue (illimitée côté plateforme) |
| **Connaissances autorisées** | FAQ & TXT (max 3 documents) | FAQ, TXT, **PDF** & **URL publique** (max 25 documents) |
| **Signature publicitaire INNOICA** | **Obligatoire côté serveur** sur chaque réponse IA | **Supprimée** |
| **Compréhension des messages vocaux (FR & EN)** | Non incluse (`voice_message_understanding = false`, réponse texte explicative) | **Incluse sans frais supplémentaires** (`voice_message_understanding = true`, détection FR/EN, transcription locale) |
| **Mémoire** | Historique récent (7 j) | Mémoire par conversation + mémoire durable par contact |
| **Supervision & Inbox** | Supervision de base | Inbox complète WhatsApp Web, Human Takeover, recherche, notes & mémoire |

---

## 3. Modèles d'Agents (Templates Préconfigurés)

Six modèles sont disponibles via un moteur d'exécution unique :
1. **Receptionist Agent** (`receptionist`) — Accueil, horaires, services, FAQ, transfert humain.
2. **Sales Agent** (`sales`) — Qualification commerciale, présentation d'offres, transmission de commandes.
3. **Support Agent** (`support`) — Assistance technique, diagnostic guidé, escalade.
4. **Booking Agent** (`booking`) — Collecte de demandes de rendez-vous sans inventer de disponibilités temps réel.
5. **Restaurant Agent** (`restaurant`) — Menu, commandes, réservations de table.
6. **Custom Agent** (`custom`) — Instructions 100 % libres.

---

## 4. Parcours Utilisateur Clés

1. **Landing Page (`/fr`, `/en`)** : Simulateur WhatsApp interactif multi-scénarios, présentation 3 étapes, comparaison transparente Free vs Starter avec bascule mensuel/annuel, FAQ interactive.
2. **Authentification & Bootstrap Workspace (`/fr/register`, `/fr/login`, `/auth/callback`)** : Création automatique du profil, du workspace Free et de l'abonnement actif via le RPC `bootstrap_user_workspace`.
3. **Configuration Agents & BYOK (`/agents/new`, `/agents/[id]`, `/ai-credentials`)** : Validation temps réel de la clé API chez le fournisseur et test interactif de l'agent.
4. **Appairage WhatsApp (`/whatsapp`)** : Saisie du numéro E.164 (indicatif +237 Cameroun par défaut) et génération d'un code à 8 caractères via Baileys.
5. **Inbox WhatsApp Web (`/conversations`)** : Interface pleine hauteur `100dvh` en 3 colonnes (liste + recherche/filtres, fil de discussion + compositeur auto-extensible, panneau d'inspection contextuel rétractable).
6. **Abonnement & Paiement Cameroun (`/subscription`)** : Déclaration de paiement Orange Money, MTN MoMo ou virement avec validation Super Admin dans `/admin`.

---

## 5. Spécifications des Évolutions v2.2 — Groupes, Vision, Documents & Campagnes

### 5.1 Configuration Modulaire des Fonctionnalités par Groupe
Chaque groupe WhatsApp dispose d'une configuration personnalisable (`whatsapp_group_configs`) héritant des paramètres globaux de l'agent avec surcharges locales :
- **Toggles modulaires** : `feature_conversational_intelligence`, `feature_moderation`, `feature_anti_link`, `feature_image_analysis`, `feature_document_analysis`.
- **Modes d'intervention** :
  - **Mode 1 : Intelligent (défaut)** : L'agent intervient spontanément sur les questions générales pertinentes pour son rôle et son catalogue, tout en respectant une cadence anti-spam (délai minimal de 25s entre deux interventions spontanées) et en filtrant les conversations privées entre membres et les bruits.
  - **Mode 2 : Sur invitation** : L'agent n'intervient que lorsqu'il est explicitement mentionné ou cité (`@numéro_bot` ou réponse citée).
  - **Mode 3 : Silencieux** : L'agent n'intervient jamais sur le plan conversationnel (seule la modération reste active si cochée).
- **Modération automatique & Sanctions progressives** :
  - Détection et suppression des liens non autorisés avec whitelist administrateurs/propriétaire.
  - Détection du marketing non sollicité et du contenu toxique.
  - Avertissements automatiques avec compteur (`group_participant_infractions`) et auto-kick optionnel à `max_warnings`.
  - Historisation complète dans `group_moderation_logs`.

### 5.2 Moteur de Vision Multi-Fournisseurs (`VisionService`)
- **Fournisseur principal** : Cloudflare Workers AI (`@cf/meta/llama-3.2-11b-vision-instruct`).
- **Fournisseur de repli (Fallback)** : Google Gemini API (`gemini-2.5-flash-image` / `gemini-flash-latest`).
- **Déduplication & Performance** : Cache SHA-256 en mémoire (TTL 24h) pour éviter les re-traitements d'images identiques.
- **Directives anti-hallucination strictes** : Interdiction d'inventer des prix, des stocks ou des promotions absents des connaissances autorisées.
- **Suivi des consommations** : Enregistrement dans `media_usage_logs`.

### 5.3 Compréhension Documentaire Sécurisée (`DocumentService`)
- **Formats supportés** : PDF (`pdf-parse`), DOCX (XML `word/document.xml`), XLSX (XML `sharedStrings.xml` / `sheet1.xml`), TXT et CSV.
- **Traitement en mémoire** : Limite stricte de 10 Mo par document, troncature sécurisée à 100 000 caractères (~25 000 tokens).
- **Comportement de clarification polie** : Lorsqu'un document est envoyé sans texte d'accompagnement, l'agent envoie une réponse de courtoisie demandant précisément ce que l'utilisateur souhaite analyser ou extraire du document.

### 5.4 Inbox WhatsApp Unifiée
- **Réponses citées (Quoted Messages)** : Prise en charge bidirectionnelle de `contextInfo.stanzaId` et `participant`. L'opérateur peut citer un message précis avec bandeau de prévisualisation et annulation rapide.
- **Organisation par Tags** :
  - **Tags de contacts** (`contact_tags`, `contact_tag_mappings`) : Classification des clients (VIP, Prospect, Support, etc.).
  - **Tags de messages** (`message_tags`, `message_tag_mappings`) : Signalement des urgences ou typologies de messages.
  - **Interdiction formelle des notes privées** : Respect strict de la souveraineté et de la simplicité des données.

### 5.5 Campagnes de Diffusion Groupée (Broadcast Campaigns)
- **Ciblage flexible** : Tous les contacts ou filtrage précis par tags de contact.
- **Variables dynamiques** : Remplacement automatique de `{nom}`, `{entreprise}`, `{date}` avec valeurs de repli (fallbacks).
- **File d'attente anti-spam** : Temporisation réglable (5s à 60s, défaut 10s) pour éviter les blocages de session WhatsApp.
- **Message test** : Envoi de prévisualisation réelle sur un numéro de test avant déclenchement.
- **Gestion de la conformité (Opt-Out)** : Table `opt_out_contacts` excluant automatiquement les contacts ayant demandé l'arrêt des messages.
- **Résilience** : En cas de déconnexion de l'appareil WhatsApp, la campagne est automatiquement mise en pause avec message explicatif sans perte d'état.


