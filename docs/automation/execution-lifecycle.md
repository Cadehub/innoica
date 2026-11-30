# Cycle de Vie des Exécutions (11 États)

## Les 11 États de la Machine d'États
- `draft` : Définition en cours de configuration.
- `ready` : Prête à être démarrée.
- `running` : En cours d'exécution active par l'orchestrateur.
- `waiting_event` : En attente d'un événement externe corrélé (réponse WhatsApp, webhook).
- `waiting_human` : En attente d'une validation explicite humaine (décision manager, devis élevé).
- `paused` : Suspendue temporairement par l'utilisateur ou le système.
- `retrying` : En échec temporaire avec réessai programmé (backoff exponentiel).
- `completed` : Terminée avec succès.
- `failed` : Échec définitif après épuisement des réessais ou erreur critique.
- `cancelled` : Annulée manuellement ou suite à un événement d'annulation.
- `expired` : Expirée après dépassement du timeout maximal sans réponse.
