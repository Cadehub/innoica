# Architecture du Moteur d'Automatisation Universel INNOICA

## 1. Vue d'Ensemble
Le Moteur d'Automatisation Universel d'INNOICA est un système d'orchestration contextuel, asynchrone et multi-acteurs basé sur le paradigme ReAct (Reasoning + Acting) et piloté par une machine à 11 états persistants. Contrairement aux moteurs basés sur des DAGs statiques et rigides, le moteur INNOICA s'adapte en temps réel aux interactions humaines complexes sur WhatsApp.

## 2. Principes Fondamentaux
1. **Aucun DAG rigide aveugle** : Les processus sont pilotés dynamiquement selon l'état réel des données et des réponses.
2. **Multi-acteurs stricts** : Distinction claire entre client, fournisseur, responsable, collaborateur, transporteur.
3. **Corrélation asynchrone** : Rattachement dynamique des réponses WhatsApp différées au contexte d'attente exact.
4. **Zéro devinette sur ambiguïté** : En cas de doute, demande explicite de clarification ou escalade humaine.
5. **Idempotence garantie** : Toutes les actions d'effets secondaires passent par l'action ledger avec clé de déduplication.
6. **Isolation RLS multi-tenant** : Ségrégation stricte des données par `workspace_id`.
