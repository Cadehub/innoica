# Modèle de Sécurité et Isolation des Données

## 1. Row Level Security (RLS)
Toutes les tables du moteur universel sont isolées par `workspace_id` :
- `automation_processes`
- `automation_executions`
- `pending_wait_contexts`
- `automation_approvals`
- `internal_tasks`
- `automation_execution_events`
- `automation_action_ledger`

## 2. Fonctions RPC Sécurisées
Les opérations internes du worker s'exécutent via 19 fonctions RPC PostgreSQL `SECURITY DEFINER` vérifiant le secret de service worker (`WORKER_INTERNAL_SECRET`) et validant l'appartenance au workspace.

## 3. Absence d'Accès SQL Direct au LLM
Le LLM n'a jamais accès à des requêtes SQL arbitraires. Toutes les interactions avec la base passent par le registre d'outils strictement typé et validé.
