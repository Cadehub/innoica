# Matrice des Tests d'Acceptation (Scénarios A à J)

| Scénario | Intitulé | Validation |
|---|---|---|
| A | Demande devis fournisseur + confirmation client | ReAct, wait_context, reprise sur réponse fournisseur |
| B | Multi-fournisseurs concurrents | Corrélation par quote_id / numéro, aucune collision |
| C | Réponse ambiguë | Détection sans devinette, demande de clarification |
| D | Exécutions concurrentes | Isolation stricte des contextes et variables |
| E | Reprise après crash | Idempotence action ledger, zéro doublon de message |
| F | Échec d'envoi & Retry | Backoff exponentiel et transition d'état |
| G | Approbation humaine | Suspension `waiting_human`, validation manager |
| H | Isolation multi-tenant RLS | Ségrégation stricte des données entre workspaces |
| I | Tâches internes | Création et suivi de tâches collaborateur |
| J | Déclencheur cron & Timeout | Expiration propre des attentes dépassées |
