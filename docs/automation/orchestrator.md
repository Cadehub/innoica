# Orchestrateur ReAct et Boucle d'Exécution

## 1. Boucle ReAct (Reasoning + Acting)
L'orchestrateur exécute une boucle itérative :
1. **Observation** : Lecture de l'historique des événements et de l'état du contexte (`context_data`).
2. **Raisonnement (Thought)** : Analyse des objectifs, vérification des conditions et sélection de la prochaine action.
3. **Action** : Invocation d'un outil métier enregistré avec validation des paramètres via schémas Zod.
4. **Enregistrement Ledger** : Revendication de l'idempotence (`worker_claim_action_idempotency`), exécution, et validation (`worker_complete_action_idempotency`).
5. **Transition d'état** : Mise à jour de l'exécution vers son nouvel état via `worker_transition_execution`.

## 2. Limites et Sécurité
- Nombre d'itérations borné (max 15 par cycle) pour prévenir toute boucle infinie.
- Gestion des interruptions pour attente d'événement externe ou approbation humaine.
