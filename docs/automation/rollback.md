# Procédure de Rollback

En cas d'anomalie critique en production :
1. Les tables universelles conservent l'historique complet sans perte de données.
2. Les conteneurs peuvent être révertis vers l'image précédente via `docker compose pull` ou rollback git.
3. Les exécutions en attente (`waiting_event`) restent intactes dans la base Supabase et reprennent normalement dès la réactivation.
