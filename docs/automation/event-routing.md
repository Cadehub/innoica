# Routage d'Événements et Hook WhatsApp

## 1. Fonctionnement du Hook Message Handler
À la réception de chaque message WhatsApp, le worker extrait :
- L'expéditeur (`senderPhone`, `chatJid`)
- Le corps du message et les médias éventuels
- Les métadonnées contextuelles (`quotedMessageId`)

## 2. Algorithme de Routage (`/api/engine/route-event`)
1. **Recherche de contextes d'attente actifs** via `worker_find_matching_waits`.
2. **Résolution unique** : Si une seule attente correspond, l'attente est résolue et l'exécution reprend immédiatement (`resumed_execution`).
3. **Détection d'ambiguïté** : Si plusieurs attentes correspondent avec un score similaire, aucune devinette n'est faite. Un message de clarification est émis (`ambiguous`).
4. **Déclenchement de nouveaux processus** : Si aucun contexte d'attente n'est actif mais que le message correspond à un déclencheur WhatsApp actif (`triggered_execution`).
5. **Fallthrough transparent** : Si le message ne concerne aucune automatisation, il est transmis à l'IA conversationnelle standard (`pass_to_ai`). Le bot n'est jamais rendu muet.
