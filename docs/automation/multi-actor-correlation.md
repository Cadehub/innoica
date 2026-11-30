# Corrélation Multi-Acteurs Asynchrone

## Rôles Métier Pris en Charge
- `client` : Client final passant commande ou demandant des informations.
- `fournisseur` : Partenaire commercial interrogé pour des devis ou approvisionnements.
- `responsable` : Décideur interne habilité à valider les demandes sensibles.
- `collaborateur` : Membre de l'équipe exécutant des tâches opérationnelles.
- `transporteur` : Prestataire logistique assurant les livraisons.

## Mécanisme de Corrélation
Les contextes d'attente (`pending_wait_contexts`) enregistrent :
- Le rôle attendu (`expected_role`)
- Le numéro de téléphone / JID attendu (`expected_actor_phone`, `expected_actor_jid`)
- Les corrélations métier (`correlation_keys` : numéro de commande, référence de devis, quoted message ID)
- Les critères de timeout et les actions de repli
