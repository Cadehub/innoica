# INNOICA WhatsApp Agents — Moteur d'Exécution IA (AI Runtime)

**Version :** 2.0  
**Statut :** Spécification Technique & Fonctionnelle

---

## 1. Responsabilités du Service `innoica-ai-runtime`

Le service `innoica-ai-runtime` est un processus Node.js / TypeScript indépendant qui gère :
1. La consommation des messages entrants mis en file d'attente Redis (`BullMQ`).
2. Le déchiffrement ponctuel et sécurisé des clés API des clients (BYOK).
3. L'assemblage du prompt avec injection de l'identité de l'agent, des règles métier, de la mémoire et des connaissances pertinentes.
4. L'appel vers le fournisseur IA choisi (OpenRouter, Groq, Google Gemini, OpenAI).
5. La validation de la réponse générée.
6. La double vérification atomique du mode de contrôle humain avant transmission au worker WhatsApp.

---

## 2. Architecture BYOK (Bring Your Own Key)

L'utilisateur configure sa propre clé API via le dashboard. Chaque clé est stockée dans la table `ai_credentials` sous forme chiffrée.

### Adaptateurs Fournisseurs Disponibles :
1. **OpenRouter (`openrouter`)** :
   - Accès aux modèles open-source et propriétaires (Llama 3.3, Mistral, Claude, DeepSeek).
   - Base URL : `https://openrouter.ai/api/v1`
   - Headers spécifiques : `HTTP-Referer` et `X-Title` INNOICA.
2. **Groq (`groq`)** :
   - Infèrence ultra-rapide (Llama 3.3 70B Versatile, Mixtral 8x7b).
   - Base URL : `https://api.groq.com/openai/v1`
3. **Google Gemini (`gemini`)** :
   - SDK officiel `@google/genai` ou API REST compatible.
   - Modèles : `gemini-1.5-flash`, `gemini-1.5-pro`, `gemini-2.0-flash`.
4. **OpenAI (`openai`)** :
   - Modèles : `gpt-4o`, `gpt-4o-mini`.

### Gestion des Erreurs et Transparence :
- **Clé invalide (`auth_error`)** : Alerte immédiate sur le dashboard client avec invitation à renouveler la clé.
- **Quota dépassé (`quota_exceeded`)** : Marquage explicite de l'erreur sans fallback payant silencieux.
- **Fournisseur en panne (`provider_unavailable`)** : Journalisation et notification dans les logs d'exécution.

---

## 3. Gestion de la Mémoire à Deux Niveaux

### Niveau 1 : Mémoire de Conversation (Court terme)
- Conserve les $N$ derniers messages échangés entre le contact et l'agent (par défaut les 10 à 20 derniers messages).
- Fournit la continuité immédiate de l'échange (questions complémentaires, références relatives).

### Niveau 2 : Mémoire Durable du Contact (Long terme)
- Stocke des entités clés associées au contact WhatsApp dans `contact_memories` :
  - Nom / Prénom déclaré.
  - Préférences (ex: plat préféré, créneau horaire souhaité, type de produit recherché).
  - Notes de contexte (ex: client régulier, entreprise de logistique).
- Chargée dynamiquement au début de chaque interaction pour personnaliser l'accueil.
- L'utilisateur peut consulter, corriger ou purger cette mémoire depuis son dashboard.

---

## 4. Protocole Human Takeover (Reprise en main Humaine)

```mermaid
sequenceDiagram
    participant Queue as Redis Queue
    participant Runtime as AI Runtime
    participant DB as Supabase DB
    participant LLM as Provider IA (BYOK)
    participant Worker as WhatsApp Worker
    actor Operator as Opérateur Humain

    Queue->>Runtime: Traite le message entrant
    Runtime->>DB: Étape 1 : Vérifie control_mode
    alt control_mode == "human_takeover" ou "paused"
        Runtime-->>Runtime: Abandon immédiat (aucune réponse générée)
    else control_mode == "ai_active"
        Runtime->>LLM: Génération de la réponse via BYOK
        LLM-->>Runtime: Réponse reçue du LLM
        
        Runtime->>DB: Étape 2 (Vérification atomique) : Vérifie control_mode
        alt Si l'opérateur a cliqué "Reprendre la main" pendant l'appel LLM
            Runtime-->>Runtime: Réponse annulée et détruite (Zero late reply)
        else Toujours "ai_active"
            Runtime->>Queue: Envoi vers file d'émission
            Queue->>Worker: sock.sendMessage
            Worker->>DB: Enregistre message sortant
        end
    end
```

### Règle d'Or :
Aucune réponse IA ne doit jamais être envoyée si un opérateur humain est intervenu sur la conversation. La vérification atomique juste avant l'envoi garantit l'absence de collision temporelle.

---

## 5. Moteur d'Exécution Opérateur (`AIOperatorEngine`)

### 5.1 Boucle Décisionnelle et Exécution Réelle
L'`AIOperatorEngine` traite les requêtes d'instructions utilisateur via l'endpoint `POST /api/operator/chat` :
1. **Validation & Isolation** : Vérifie l'appartenance de l'agent au workspace (`workspace_id`) et récupère la conversation active (`agent_conversations`).
2. **Enregistrement du message utilisateur** : Persiste le message dans `agent_messages`.
3. **Analyse de l'instruction & Décomposition** :
   - Détection des actions requises (création/modification de contact, mémoire, tâche, mission, délégation).
   - Identification des arguments clés (noms, numéros E.164, critères, assignations).
   - Détection d'informations manquantes : si un paramètre critique manque, une question claire est formulée sans interrompre le suivi contextuel.
4. **Vérification des Permissions Granulaires** :
   - Avant chaque appel d'outil, vérification via RPC PostgreSQL `worker_operator_check_permission`.
   - Si la permission est désactivée (`is_allowed = false`), l'outil est rejeté avec statut `rejected` et une explication claire est transmise à l'utilisateur.
5. **Exécution des Outils Métier Réels via `ToolRegistry`** :
   - Exécution directe sur PostgreSQL (`contacts`, `agent_memory`, `internal_tasks`, `agent_delegations`, etc.).
   - Clé d'idempotence et journalisation d'étape.
6. **Vérification Post-Exécution en Base de Données** :
   - Chaque action réussie est confirmée (`verified: true`) avec référence ID et détail factuel.
   - Si l'outil échoue, l'erreur réelle est rapportée sans faux positifs.
7. **Persistance de la Réponse de l'Agent** :
   - Message agent inséré dans `agent_messages` avec trace JSONB complète des outils exécutés (`tool_calls`).

### 5.2 Outils Opérateur Enregistrés
- `upsert_contact` : Création ou mise à jour de fiche contact/client.
- `update_contact` : Modification ciblée d'attributs d'un contact existant.
- `search_contacts` : Recherche de contacts par nom, rôle ou numéro.
- `add_agent_note` : Enregistrement d'une note ou préférence dans `agent_memory`.
- `get_agent_memory` : Consultation de la mémoire opérationnelle de l'agent.
- `create_internal_task` : Création et assignation de tâche interne dans `internal_tasks`.
- `create_persistent_mission` : Lancement d'une mission asynchrone persistante (`automation_executions`).
- `get_mission_status` : Consultation de l'état d'avancement d'une mission.
- `delegate_to_agent` : Délégation d'une sous-tâche à un autre agent du workspace (`agent_delegations`).

