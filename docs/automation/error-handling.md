# Gestion des Erreurs et Résilience

## 1. Stratégie de Réessai
- Retries automatiques avec backoff exponentiel pour les erreurs réseau ou temporaires.
- Enregistrement du compteur `retry_count` sur chaque exécution.
- Passage à l'état `failed` avec alerte si le nombre maximal de tentatives est atteint.

## 2. Reprise sur Crash
Au démarrage du service ou après une panne, le scheduler balaie les exécutions interrompues en état `running` ou `retrying` et reprend leur exécution sans risque de doublon grâce à l'action ledger.
