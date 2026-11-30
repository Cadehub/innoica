# Architecture Decision Records (ADR)

## ADR 001 : Abandon des DAGs statiques au profit d'un Moteur ReAct Contextuel
- **Contexte** : Les graphes rigides (façon constructeur n8n/Zapier) échouent dès qu'un humain répond en retard, de manière partielle, ou avec une formulation inattendue sur WhatsApp.
- **Décision** : Adopter un moteur ReAct où chaque pas de raisonnement analyse dynamiquement la conversation et invoque des outils typés.
- **Conséquences** : Flexibilité maximale, prise en charge native du langage naturel, robustesse face aux imprévus de la communication humaine.
