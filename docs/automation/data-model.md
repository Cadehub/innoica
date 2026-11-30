# Schéma de Données Supabase Universel

Le schéma repose sur la migration `20261121000015_universal_automation_engine_v2.sql` :
- `automation_processes` : Définitions de processus créés en langage naturel.
- `automation_executions` : Instances d'exécution avec état, variables et étapes.
- `pending_wait_contexts` : Points d'attente asynchrones pour réponses WhatsApp.
- `automation_approvals` : Demandes d'approbation humaine en attente.
- `internal_tasks` : Tâches internes générées lors des workflows.
- `automation_execution_events` : Fil d'audit complet de toutes les étapes et décisions.
- `automation_action_ledger` : Journal d'idempotence prévenant les doublons d'actions.
