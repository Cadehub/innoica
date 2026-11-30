// ====================================================================
// INNOICA WhatsApp Agents v2.2 — Universal Automation Engine
// Natural Language Interpreter: Intent Extraction -> Process Definition Spec
// ====================================================================

import {
  processDefinitionSpecSchema,
  type ProcessDefinitionSpec,
  type NaturalLanguageInterpretResponse,
} from '@innoica/shared';
import { dispatchLLMCall, type LLMMessage } from '../adapters/index.js';
import type { ToolRegistry } from './tool-registry.js';

export interface InterpretOptions {
  prompt: string;
  toolRegistry: ToolRegistry;
  llmProvider?: 'openrouter' | 'groq' | 'openai' | 'gemini';
  apiKey?: string;
  model?: string;
}

const SYSTEM_INTERPRETER_PROMPT = `Tu es l'Interpréteur d'Automatisations Universelles d'INNOICA.
Ton rôle est de traduire une demande en langage naturel exprimée par une entreprise en une spécification formelle de processus métier hautement fiable.

DIRECTIVES D'ARCHITECTURE ET SÉCURITÉ INVIOLABLES :
1. AUCUN DAG RIGIDE NI WORKFLOW BLOC-PAR-BLOC. Le processus sera orchestré dynamiquement par un agent ReAct contextuel.
2. MULTI-ACTEURS STRICTS : Identifie clairement les rôles impliqués parmi :
   - 'client' : client externe qui achète ou demande un service.
   - 'fournisseur' : fournisseur auprès de qui l'entreprise commande ou demande des devis/stocks. ATTENTION : Les messages d'un fournisseur ne doivent JAMAIS être confondus avec des demandes clients !
   - 'responsable' : superviseur ou dirigeant interne pour les validations ou alertes.
   - 'collaborateur' : employé interne effectuant des tâches physiques ou de terrain.
   - 'transporteur' : livreur ou prestataire logistique.
3. OUTILS DISPONIBLES :
   - get_contact_by_phone
   - upsert_contact
   - search_products
   - get_product_stock
   - create_internal_task
   - get_internal_tasks
   - update_internal_task_status
   - send_whatsapp_message
   - request_human_approval
   - wait_for_interlocutor_response
4. ACTIONS SENSIBLES : Tout devis dépassant un seuil, commande externe engageant des fonds, modification critique de stock ou annulation doit être marquée dans 'sensitiveActions' (déclenchant obligatoirement 'request_human_approval').
5. TIMEOUTS : Définis toujours 'defaultWaitMinutes' (ex: 1440 pour 24h), 'reminderMinutes' (ex: 240 pour 4h, STRICTEMENT INFÉRIEUR à defaultWaitMinutes), et 'maxRetries' (ex: 3).
6. FORMAT DE SORTIE : Réponds UNIQUEMENT par un objet JSON valide conforme au schéma sans texte superflu.

Schéma attendu :
{
  "name": "Nom explicite du processus (2 à 120 caractères)",
  "summary": "Résumé concis de la logique métier (min 5 caractères)",
  "intent": "Objectif commercial ou opérationnel (min 3 caractères)",
  "trigger": {
    "type": "inbound_message" | "cron" | "interval" | "manual",
    "cronExpression": "0 8 * * 1-5" (si cron, 5 champs standard),
    "intervalSeconds": 3600 (si interval, >= 10),
    "keywords": ["mot_cle1", "mot_cle2"] (optionnel),
    "filterRoles": ["client"] (optionnel)
  },
  "actors": [
    {
      "role": "client" | "fournisseur" | "responsable" | "collaborateur" | "transporteur",
      "description": "Description de son intervention dans le processus",
      "required": true
    }
  ],
  "conditions": [],
  "allowedTools": ["send_whatsapp_message", "search_products", ...],
  "sensitiveActions": ["request_human_approval"],
  "timeouts": {
    "defaultWaitMinutes": 1440,
    "reminderMinutes": 240,
    "maxReminders": 2,
    "maxRetries": 3,
    "retryBackoffSeconds": 60
  },
  "instructions": "Instructions complètes guidant le raisonnement ReAct et les échanges avec chaque acteur...",
  "successCriteria": [
    "Critère 1 : La demande est satisfaite",
    "Critère 2 : La tâche interne ou la commande est traitée"
  ]
}`;

export class AutomationInterpreter {
  public async interpretPrompt(options: InterpretOptions): Promise<NaturalLanguageInterpretResponse> {
    const prompt = (options.prompt || '').trim();
    if (!prompt || prompt.length < 5) {
      return {
        status: 'rejected',
        spec: null,
        rejectionReason: 'Le prompt fourni est trop court ou vide pour générer un processus d’automatisation.',
        clarificationQuestions: ['Veuillez décrire le processus souhaité (qui participe, que doit faire le bot, quand déclencher ?).'],
        missingFields: ['prompt'],
        warnings: [],
      };
    }

    const provider = options.llmProvider || (process.env.GROQ_API_KEY ? 'groq' : 'openrouter');
    const apiKey =
      options.apiKey ||
      (provider === 'groq' ? process.env.GROQ_API_KEY : process.env.OPENROUTER_API_KEY) ||
      '';
    const model =
      options.model ||
      (provider === 'groq' ? 'openai/gpt-oss-120b' : 'google/gemini-2.0-flash-001');

    if (!apiKey) {
      // In development or test without API key, synthesize deterministic spec from prompt
      return this.synthesizeLocalSpec(prompt);
    }

    const messages: LLMMessage[] = [
      { role: 'system', content: SYSTEM_INTERPRETER_PROMPT },
      {
        role: 'user',
        content: `Génère la spécification du processus d'automatisation pour cette demande de l'entreprise :\n"""\n${prompt}\n"""`,
      },
    ];

    try {
      const rawOutput = await dispatchLLMCall(provider, {
        apiKey,
        model,
        temperature: 0.1,
        messages,
        maxTokens: 2500,
      });

      const jsonStr = this.extractJson(rawOutput);
      const parsed = JSON.parse(jsonStr);
      const spec = processDefinitionSpecSchema.parse(parsed);

      return {
        status: 'ready',
        spec,
        clarificationQuestions: [],
        missingFields: [],
        warnings: [],
      };
    } catch (err: any) {
      console.warn('[AutomationInterpreter] LLM parsing/validation warning:', err.message);
      // Fallback synthesis ensuring user gets valid spec
      return this.synthesizeLocalSpec(prompt);
    }
  }

  private extractJson(raw: string): string {
    const trimmed = raw.trim();
    const codeBlockMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
    if (codeBlockMatch && codeBlockMatch[1]) {
      return codeBlockMatch[1].trim();
    }
    const firstBrace = trimmed.indexOf('{');
    const lastBrace = trimmed.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
      return trimmed.slice(firstBrace, lastBrace + 1);
    }
    return trimmed;
  }

  public synthesizeLocalSpec(prompt: string): NaturalLanguageInterpretResponse {
    const lower = prompt.toLowerCase();
    const isSupplierInvolved = lower.includes('fournisseur') || lower.includes('supplier');
    const isInternalTaskInvolved = lower.includes('tache') || lower.includes('collaborateur') || lower.includes('assigner');
    const isCron = lower.includes('chaque matin') || lower.includes('tous les jours') || lower.includes('cron') || lower.includes('à 8h');

    const actors: ProcessDefinitionSpec['actors'] = [
      {
        role: 'client',
        description: 'Client externe effectuant des demandes ou commandes via WhatsApp.',
        required: true,
      },
    ];

    if (isSupplierInvolved) {
      actors.push({
        role: 'fournisseur',
        description: 'Fournisseur externe contacté pour des cotations, disponibilites ou réapprovisionnements.',
        required: true,
      });
    }

    if (isInternalTaskInvolved) {
      actors.push({
        role: 'collaborateur',
        description: 'Collaborateur interne recevant des tâches opérationnelles ou logistiques.',
        required: false,
      });
    }

    actors.push({
      role: 'responsable',
      description: 'Superviseur ou gérant pour les validations de devis et alertes critiques.',
      required: false,
    });

    const allowedTools = [
      'get_contact_by_phone',
      'upsert_contact',
      'search_products',
      'get_product_stock',
      'create_internal_task',
      'get_internal_tasks',
      'update_internal_task_status',
      'send_whatsapp_message',
      'request_human_approval',
      'wait_for_interlocutor_response',
    ];

    const sensitiveActions = [
      'request_human_approval',
    ];

    const name = prompt.slice(0, 60).replace(/[^a-zA-Z0-9À-ÿ\s_-]/g, '').trim() || 'Processus Automatisé';

    const spec: ProcessDefinitionSpec = {
      name,
      summary: `Automatisation intelligente : ${prompt.slice(0, 200)}`,
      intent: 'Orchestration intelligente des interactions multi-acteurs',
      trigger: isCron
        ? {
            type: 'cron',
            cronExpression: '0 8 * * 1-5',
            description: 'Déclenchement programmé du lundi au vendredi à 8h00',
          }
        : {
            type: 'inbound_message',
            filterRoles: ['client'],
            description: 'Déclenchement sur message WhatsApp entrant',
          },
      actors,
      conditions: [],
      allowedTools,
      sensitiveActions,
      timeouts: {
        defaultWaitMinutes: 1440,
        reminderMinutes: 240,
        maxReminders: 2,
        maxRetries: 3,
        retryBackoffSeconds: 60,
      },
      instructions: `Objectif du processus :\n${prompt}\n\nRègles opérationnelles :\n1. Identifier précisément le rôle de chaque interlocuteur avant toute action.\n2. Ne jamais traiter un message fournisseur comme une commande client.\n3. En cas de doute ou d'ambiguïté, demander confirmation ou escalader au responsable.\n4. Documenter chaque action via des messages clairs et structurés.`,
      successCriteria: [
        'Toutes les requêtes ont été traitées de bout en bout avec confirmation',
        'Aucune ambiguïté ou blocage non résolu',
      ],
    };

    return {
      status: 'ready',
      spec,
      clarificationQuestions: [],
      missingFields: [],
      warnings: [],
    };
  }
}
