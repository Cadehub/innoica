# Stratégie de Test du Moteur

## Niveaux de Test
1. **Tests Unitaires** (`packages/shared/src/__tests__/automation-engine.test.ts`) : Validation des schémas Zod, typage et helpers.
2. **Tests RLS & Base de Données** (`tests/automation-db-rls.test.ts`) : Vérification de l'étanchéité multi-tenant et des RPCs.
3. **Tests End-to-End (Scénarios A à J)** (`tests/automation-e2e/scenarios.e2e.ts`) : Validation complète sur simulateurs réalistes.
