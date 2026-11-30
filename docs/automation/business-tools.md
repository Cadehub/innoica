# Registre des Outils Métier (Tool Registry)

Le moteur dispose de 10 outils métier standardisés, sécurisés et validés par des schémas Zod :

1. `send_whatsapp_message` : Envoi de message WhatsApp textuel avec gestion des citations.
2. `send_whatsapp_template` : Envoi de template interactif ou structuré.
3. `query_products` : Recherche dans le catalogue produit du workspace.
4. `query_store_orders` : Consultation des commandes et détails d'achats.
5. `update_store_order_status` : Modification sécurisée de l'état d'une commande.
6. `query_contacts` : Recherche de coordonnées de clients ou fournisseurs.
7. `create_wait_context` : Mise en pause de l'exécution en attente d'un message d'un acteur précis.
8. `request_human_approval` : Suspension pour solliciter l'accord d'un responsable.
9. `create_internal_task` : Création d'une tâche assignée à un collaborateur.
10. `update_internal_task` : Mise à jour du statut ou des notes d'une tâche interne.
