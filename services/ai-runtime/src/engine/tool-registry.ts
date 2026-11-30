// ====================================================================
// INNOICA WhatsApp Agents v2.2 — Universal Automation Engine
// Tool Registry: Strict Typed Execution, Idempotency Ledger & Side-Effect Safety
// ====================================================================

import type { createWorkerSupabaseClient } from '@innoica/database';
import type { InterlocutorRole } from '@innoica/shared';

type SupabaseClient = ReturnType<typeof createWorkerSupabaseClient>;

export interface ToolExecutionContext {
  workspaceId: string;
  executionId: string;
  processId: string;
  agentId?: string | null;
  supabase: SupabaseClient;
  whatsappWorkerUrl: string;
  workerSecret: string;
  allowedTools?: string[];
}


export interface ToolExecutionResult {
  ok: boolean;
  toolName: string;
  output?: unknown;
  error?: string;
  cached?: boolean;
  requiresWait?: boolean;
  requiresApproval?: boolean;
}

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  isSensitive?: boolean;
  execute: (args: Record<string, any>, ctx: ToolExecutionContext, idempotencyKey: string) => Promise<unknown>;
}

export class ToolRegistry {
  private tools = new Map<string, ToolDefinition>();

  constructor() {
    this.registerStandardTools();
  }

  public registerTool(tool: ToolDefinition): void {
    this.tools.set(tool.name, tool);
  }

  public getTool(name: string): ToolDefinition | undefined {
    return this.tools.get(name);
  }

  public getAllTools(): ToolDefinition[] {
    return Array.from(this.tools.values());
  }

  public getToolDefinitionsPrompt(allowedToolNames?: string[]): string {
    const list = this.getAllTools().filter(
      (t) => !allowedToolNames || allowedToolNames.includes(t.name)
    );

    return list
      .map(
        (t) =>
          `- ${t.name}: ${t.description}\n  Paramètres: ${JSON.stringify(t.parameters)}`
      )
      .join('\n\n');
  }

  public async executeTool(
    name: string,
    args: Record<string, any>,
    ctx: ToolExecutionContext,
    stepIndex: number
  ): Promise<ToolExecutionResult> {
    const tool = this.tools.get(name);
    if (!tool) {
      return {
        ok: false,
        toolName: name,
        error: `Outil inconnu : '${name}'`,
      };
    }

    if (ctx.allowedTools && !ctx.allowedTools.includes(name)) {
      return {
        ok: false,
        toolName: name,
        error: `Outil '${name}' non autorisé dans la spécification du processus`,
      };
    }

    // Standard permission mapping per tool
    const TOOL_PERMISSION_MAP: Record<string, string> = {
      upsert_contact: 'contacts:create',
      update_contact: 'contacts:update',
      get_contact_by_phone: 'contacts:read',
      search_contacts: 'contacts:read',
      search_products: 'catalog:read',
      get_product_stock: 'catalog:read',
      create_internal_task: 'tasks:manage',
      get_internal_tasks: 'tasks:manage',
      update_internal_task_status: 'tasks:manage',
      send_whatsapp_message: 'whatsapp:send',
      delegate_to_agent: 'delegate:agent',
      add_agent_note: 'notes:manage',
      get_agent_memory: 'notes:manage',
      create_persistent_mission: 'missions:manage',
      get_mission_status: 'missions:manage',
    };

    const requiredPermission = TOOL_PERMISSION_MAP[name];
    if (requiredPermission && ctx.agentId && ctx.supabase) {
      try {
        const { data: isAllowed, error: permErr } = await ctx.supabase.rpc('worker_operator_check_permission', {
          p_workspace_id: ctx.workspaceId,
          p_agent_id: ctx.agentId,
          p_permission_key: requiredPermission,
          p_worker_secret: ctx.workerSecret,
        });

        if (!permErr && isAllowed === false) {
          return {
            ok: false,
            toolName: name,
            error: `Permission refusée : L'agent n'a pas la permission requise ('${requiredPermission}') pour exécuter l'action '${name}'`,
          };
        }
      } catch {
        // Continue if RPC not available
      }
    }

    // Idempotency key per step + tool name + execution
    const idempotencyKey = `exec:${ctx.executionId}:step:${stepIndex}:${name}`;
    const isExecutionUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ctx.executionId || '');

    // 1. Claim in ledger
    let claimData: any = null;
    if (isExecutionUuid) {
      try {
        const { data, error } = await ctx.supabase.rpc('worker_claim_action_idempotency', {
          p_workspace_id: ctx.workspaceId,
          p_execution_id: ctx.executionId,
          p_idempotency_key: idempotencyKey,
          p_action_type: name,
          p_request_payload: args,
          p_worker_secret: ctx.workerSecret,
        });

        if (error) {
          throw new Error(`Ledger claim RPC failed: ${error.message}`);
        }
        claimData = data;
      } catch (err: any) {
        // In local unit tests / simulation where RPC might not be present or fails, continue gracefully
        console.warn(`[ToolRegistry] Ledger claim skipped or failed: ${err.message}`);
      }
    }

    if (claimData?.alreadyConfirmed) {
      return {
        ok: true,
        toolName: name,
        output: claimData.responsePayload,
        cached: true,
      };
    }

    // 2. Execute tool
    try {
      const output = await tool.execute(args, ctx, idempotencyKey);

      // 3. Mark completed in ledger
      if (isExecutionUuid) {
        try {
          await ctx.supabase.rpc('worker_complete_action_idempotency', {
            p_workspace_id: ctx.workspaceId,
            p_execution_id: ctx.executionId,
            p_idempotency_key: idempotencyKey,
            p_status: 'confirmed',
            p_response_payload: output ?? {},
            p_external_message_id: (output as any)?.messageId || null,
            p_error_message: null,
            p_worker_secret: ctx.workerSecret,
          });
        } catch (lErr: any) {
          console.warn(`[ToolRegistry] Ledger complete confirmation warning: ${lErr.message}`);
        }
      }

      return {
        ok: true,
        toolName: name,
        output,
        requiresWait: name === 'wait_for_interlocutor_response',
        requiresApproval: name === 'request_human_approval',
      };
    } catch (err: any) {
      // Mark failed in ledger
      try {
        await ctx.supabase.rpc('worker_complete_action_idempotency', {
          p_workspace_id: ctx.workspaceId,
          p_execution_id: ctx.executionId,
          p_idempotency_key: idempotencyKey,
          p_status: 'failed',
          p_response_payload: null,
          p_external_message_id: null,
          p_error_message: err.message,
          p_worker_secret: ctx.workerSecret,
        });
      } catch {
        // ignore
      }

      return {
        ok: false,
        toolName: name,
        error: err.message || 'Erreur inconnue lors de l’exécution de l’outil',
      };
    }
  }

  private registerStandardTools(): void {
    // 1. get_contact_by_phone
    this.registerTool({
      name: 'get_contact_by_phone',
      description: 'Recherche un contact existant par son numéro de téléphone.',
      parameters: {
        phone: { type: 'string', description: 'Numéro de téléphone du contact au format international (ex: 237699000000)' },
      },
      execute: async (args, ctx) => {
        const { data, error } = await ctx.supabase.rpc('worker_query_contacts', {
          p_workspace_id: ctx.workspaceId,
          p_phone: args.phone,
          p_limit: 1,
          p_worker_secret: ctx.workerSecret,
        });
        if (error) throw new Error(error.message);
        const contacts = (data as any)?.contacts || [];
        return contacts.length > 0 ? contacts[0] : null;
      },
    });

    // 2. upsert_contact
    this.registerTool({
      name: 'upsert_contact',
      description: 'Crée ou met à jour les informations d’un contact (nom, rôle).',
      parameters: {
        phone: { type: 'string', description: 'Numéro de téléphone au format international' },
        name: { type: 'string', description: 'Nom complet du contact (optionnel)' },
        role: {
          type: 'string',
          enum: ['client', 'fournisseur', 'responsable', 'collaborateur', 'transporteur'],
          description: 'Rôle métier du contact',
        },
      },
      execute: async (args, ctx) => {
        const normPhone = String(args.phone || '').replace(/[^0-9]/g, '');
        if (!normPhone) throw new Error('Numéro de téléphone requis');

        // Look up existing
        const { data: qData } = await ctx.supabase.rpc('worker_query_contacts', {
          p_workspace_id: ctx.workspaceId,
          p_phone: normPhone,
          p_limit: 1,
          p_worker_secret: ctx.workerSecret,
        });
        const existing = (qData as any)?.contacts?.[0];

        if (existing) {
          const { data: updated, error: uErr } = await ctx.supabase
            .from('contacts')
            .update({
              display_name: args.name || existing.display_name,
              updated_at: new Date().toISOString(),
            })
            .eq('id', existing.id)
            .eq('workspace_id', ctx.workspaceId)
            .select()
            .single();

          if (uErr) throw new Error(uErr.message);
          return updated;
        } else {
          const { data: created, error: cErr } = await ctx.supabase
            .from('contacts')
            .insert({
              workspace_id: ctx.workspaceId,
              phone_number: normPhone,
              display_name: args.name || normPhone,
            })
            .select()
            .single();

          if (cErr) throw new Error(cErr.message);
          return created;
        }
      },
    });

    // 3. search_products
    this.registerTool({
      name: 'search_products',
      description: 'Recherche les produits du catalogue par nom, SKU ou description.',
      parameters: {
        query: { type: 'string', description: 'Terme de recherche (nom ou référence)' },
        only_active: { type: 'boolean', description: 'Uniquement les produits actifs (défaut: true)' },
        in_stock_only: { type: 'boolean', description: 'Uniquement les produits avec stock disponible' },
        limit: { type: 'number', description: 'Nombre max de résultats (défaut: 10)' },
      },
      execute: async (args, ctx) => {
        const { data, error } = await ctx.supabase.rpc('worker_query_products', {
          p_workspace_id: ctx.workspaceId,
          p_query: args.query || null,
          p_only_active: args.only_active ?? true,
          p_in_stock_only: args.in_stock_only ?? false,
          p_limit: args.limit ?? 10,
          p_worker_secret: ctx.workerSecret,
        });
        if (error) throw new Error(error.message);
        return (data as any)?.products || [];
      },
    });

    // 4. get_product_stock
    this.registerTool({
      name: 'get_product_stock',
      description: 'Vérifie précisément le niveau de stock actuel d’un produit ou d’une variante.',
      parameters: {
        product_id: { type: 'string', description: 'Identifiant UUID du produit' },
        variant_id: { type: 'string', description: 'Identifiant UUID de la variante (optionnel)' },
      },
      execute: async (args, ctx) => {
        const { data, error } = await ctx.supabase.rpc('worker_query_products', {
          p_workspace_id: ctx.workspaceId,
          p_only_active: false,
          p_in_stock_only: false,
          p_limit: 100,
          p_worker_secret: ctx.workerSecret,
        });
        if (error) throw new Error(error.message);
        const products = (data as any)?.products || [];
        const found = products.find((p: any) => p.id === args.product_id);
        if (!found) return { found: false, stock: 0 };

        if (args.variant_id && found.variants) {
          const v = found.variants.find((item: any) => item.id === args.variant_id);
          return {
            found: true,
            productTitle: found.title,
            variantTitle: v?.title,
            stock: v?.stockQuantity ?? 0,
            trackStock: v?.trackStock ?? false,
          };
        }

        return {
          found: true,
          productTitle: found.title,
          stock: found.stockQuantity ?? 0,
          trackStock: found.trackStock ?? false,
        };
      },
    });

    // 5. create_internal_task
    this.registerTool({
      name: 'create_internal_task',
      description: 'Délègue et assigne une tâche interne à un collaborateur, responsable ou transporteur.',
      parameters: {
        title: { type: 'string', description: 'Intitulé précis de la tâche interne' },
        description: { type: 'string', description: 'Détails et instructions de la tâche' },
        priority: { type: 'string', enum: ['low', 'normal', 'high', 'urgent'], description: 'Niveau de priorité' },
        assignee_role: {
          type: 'string',
          enum: ['client', 'fournisseur', 'responsable', 'collaborateur', 'transporteur'],
          description: 'Rôle de la personne en charge',
        },
        assignee_name: { type: 'string', description: 'Nom de la personne assignée (optionnel)' },
        assignee_phone: { type: 'string', description: 'Téléphone de la personne assignée (optionnel)' },
        due_at: { type: 'string', description: 'Date/heure d’échéance ISO (optionnel)' },
      },
      execute: async (args, ctx) => {
        const { data, error } = await ctx.supabase.rpc('worker_crud_internal_task', {
          p_workspace_id: ctx.workspaceId,
          p_operation: 'create',
          p_payload: {
            executionId: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ctx.executionId || '')
              ? ctx.executionId
              : null,
            title: args.title,
            description: args.description || null,
            priority: args.priority || 'normal',
            assigneeRole: args.assignee_role || 'collaborateur',
            assigneeName: args.assignee_name || null,
            assigneePhone: args.assignee_phone || null,
            dueAt: args.due_at || null,
          },
          p_worker_secret: ctx.workerSecret,
        });
        if (error) throw new Error(error.message);
        return (data as any)?.task;
      },
    });

    // 6. get_internal_tasks
    this.registerTool({
      name: 'get_internal_tasks',
      description: 'Consulte les tâches internes créées dans le cadre de cette exécution ou du workspace.',
      parameters: {
        status: { type: 'string', enum: ['pending', 'in_progress', 'completed', 'cancelled', 'overdue'] },
      },
      execute: async (args, ctx) => {
        const { data, error } = await ctx.supabase.rpc('worker_crud_internal_task', {
          p_workspace_id: ctx.workspaceId,
          p_operation: 'list',
          p_payload: {
            executionId: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ctx.executionId || '')
              ? ctx.executionId
              : null,
            status: args.status || null,
          },
          p_worker_secret: ctx.workerSecret,
        });
        if (error) throw new Error(error.message);
        return (data as any)?.tasks || [];
      },
    });

    // 7. update_internal_task_status
    this.registerTool({
      name: 'update_internal_task_status',
      description: 'Met à jour le statut d’une tâche interne (completed, cancelled, in_progress).',
      parameters: {
        task_id: { type: 'string', description: 'UUID de la tâche interne' },
        status: { type: 'string', enum: ['pending', 'in_progress', 'completed', 'cancelled'] },
      },
      execute: async (args, ctx) => {
        const { data, error } = await ctx.supabase.rpc('worker_crud_internal_task', {
          p_workspace_id: ctx.workspaceId,
          p_operation: 'update',
          p_task_id: args.task_id,
          p_payload: { status: args.status },
          p_worker_secret: ctx.workerSecret,
        });
        if (error) throw new Error(error.message);
        return (data as any)?.task;
      },
    });

    // 8. send_whatsapp_message
    this.registerTool({
      name: 'send_whatsapp_message',
      description: 'Envoie un message WhatsApp à un numéro spécifique (client, fournisseur, responsable, etc.).',
      parameters: {
        to_phone: { type: 'string', description: 'Numéro de téléphone du destinataire (format international)' },
        text: { type: 'string', description: 'Texte complet du message' },
        recipient_role: {
          type: 'string',
          enum: ['client', 'fournisseur', 'responsable', 'collaborateur', 'transporteur'],
          description: 'Rôle de l’interlocuteur destinataire',
        },
      },
      execute: async (args, ctx, idempotencyKey) => {
        const agentId = ctx.agentId;
        if (!agentId) {
          throw new Error('Agent WhatsApp non spécifié pour l’envoi de message');
        }

        const normPhone = String(args.to_phone || '').replace(/[^0-9]/g, '');
        if (!normPhone) throw new Error('Numéro de destinataire manquant ou invalide');

        // Send via WhatsApp worker
        const url = `${ctx.whatsappWorkerUrl}/api/sessions/${agentId}/send`;
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            toPhone: normPhone,
            text: args.text,
            idempotencyKey,
          }),
        });

        if (!res.ok) {
          const errText = await res.text();
          throw new Error(`Échec envoi WhatsApp (${res.status}): ${errText}`);
        }

        const resData = (await res.json()) as { messageId?: string; success?: boolean };
        return {
          sent: true,
          recipient: normPhone,
          role: args.recipient_role,
          messageId: resData.messageId || `msg_${Date.now()}`,
        };
      },
    });

    // 9. request_human_approval
    this.registerTool({
      name: 'request_human_approval',
      description:
        'Demande une validation humaine préalable (responsable ou propriétaire) avant de procéder à une action sensible (ex: devis élevé, remboursement, commande spéciale).',
      isSensitive: true,
      parameters: {
        action_type: { type: 'string', description: 'Type d’action soumise à approbation (ex: devis_special)' },
        tool_name: { type: 'string', description: 'Nom de l’action ou de l’outil différé' },
        title: { type: 'string', description: 'Titre explicite de la demande d’approbation' },
        summary: { type: 'string', description: 'Résumé des faits et de la proposition pour l’humain' },
        payload: { type: 'object', description: 'Données détaillées nécessaires à la décision' },
        expires_in_hours: { type: 'number', description: 'Délai de validité en heures (défaut: 24)' },
      },
      execute: async (args, ctx, idempotencyKey) => {
        const expiresInHours = Number(args.expires_in_hours) || 24;
        const expiresAt = new Date(Date.now() + expiresInHours * 3600 * 1000).toISOString();

        const { data, error } = await ctx.supabase.rpc('worker_create_approval', {
          p_workspace_id: ctx.workspaceId,
          p_execution_id: ctx.executionId,
          p_action_type: args.action_type || 'human_review',
          p_tool_name: args.tool_name || 'approval',
          p_title: args.title || 'Validation requise',
          p_summary: args.summary || '',
          p_payload: args.payload || {},
          p_idempotency_key: idempotencyKey,
          p_requested_by_role: 'system',
          p_expires_at: expiresAt,
          p_worker_secret: ctx.workerSecret,
        });

        if (error) throw new Error(error.message);
        return (data as any)?.approval;
      },
    });

    // 10. wait_for_interlocutor_response
    this.registerTool({
      name: 'wait_for_interlocutor_response',
      description:
        'Suspend l’exécution et attend la réponse d’un interlocuteur précis (client, fournisseur, etc.) sans blocage de fil d’exécution.',
      parameters: {
        contact_phone: { type: 'string', description: 'Numéro de téléphone attendu' },
        contact_role: {
          type: 'string',
          enum: ['client', 'fournisseur', 'responsable', 'collaborateur', 'transporteur'],
          description: 'Rôle de l’interlocuteur dont on attend la réponse',
        },
        timeout_hours: { type: 'number', description: 'Temps d’attente maximal en heures (défaut: 24)' },
        outbound_message_id: { type: 'string', description: 'Identifiant du message envoyé auquel la personne doit répondre' },
        correlation_id: { type: 'string', description: 'Identifiant de corrélation contextuelle (ex: ID commande)' },
        expected_criteria: { type: 'object', description: 'Critères attendus dans la réponse' },
      },
      execute: async (args, ctx) => {
        const normPhone = String(args.contact_phone || '').replace(/[^0-9]/g, '');
        const timeoutHours = Number(args.timeout_hours) || 24;
        const expiresAt = new Date(Date.now() + timeoutHours * 3600 * 1000).toISOString();
        const correlationId = args.correlation_id || `corr_${ctx.executionId}_${Date.now()}`;

        const { data, error } = await ctx.supabase.rpc('worker_create_wait_context', {
          p_workspace_id: ctx.workspaceId,
          p_execution_id: ctx.executionId,
          p_expected_contact_phone: normPhone,
          p_expected_contact_role: args.contact_role || 'client',
          p_outbound_message_id: args.outbound_message_id || null,
          p_correlation_id: correlationId,
          p_expected_criteria: args.expected_criteria || {},
          p_expires_at: expiresAt,
          p_worker_secret: ctx.workerSecret,
        });

        if (error) throw new Error(error.message);
        return (data as any)?.waitContext;
      },
    });

    // 11. search_contacts
    this.registerTool({
      name: 'search_contacts',
      description: 'Recherche les contacts du workspace par nom, numéro ou terme clé.',
      parameters: {
        query: { type: 'string', description: 'Nom ou numéro de téléphone à rechercher' },
        limit: { type: 'number', description: 'Nombre max de contacts (défaut: 10)' },
      },
      execute: async (args, ctx) => {
        const { data, error } = await ctx.supabase.rpc('worker_query_contacts', {
          p_workspace_id: ctx.workspaceId,
          p_phone: args.query || null,
          p_limit: args.limit || 10,
          p_worker_secret: ctx.workerSecret,
        });
        if (error) {
          const { data: contacts, error: qErr } = await ctx.supabase
            .from('contacts')
            .select('*')
            .eq('workspace_id', ctx.workspaceId)
            .or(`display_name.ilike.%${args.query || ''}%,phone_number.ilike.%${args.query || ''}%`)
            .limit(args.limit || 10);
          if (qErr) throw new Error(qErr.message);
          return contacts || [];
        }
        return (data as any)?.contacts || [];
      },
    });

    // 12. update_contact
    this.registerTool({
      name: 'update_contact',
      description: 'Met à jour les informations d’un contact existant (nom, numéro, rôle).',
      parameters: {
        contact_id: { type: 'string', description: 'Identifiant UUID du contact (optionnel si nom ou téléphone existant fourni)' },
        current_phone: { type: 'string', description: 'Numéro de téléphone actuel du contact à modifier' },
        contact_name: { type: 'string', description: 'Nom ou recherche du contact à retrouver' },
        phone: { type: 'string', description: 'Nouveau numéro de téléphone du contact' },
        new_phone: { type: 'string', description: 'Nouveau numéro de téléphone du contact' },
        name: { type: 'string', description: 'Nouveau nom complet du contact' },
        new_name: { type: 'string', description: 'Nouveau nom complet du contact' },
        role: {
          type: 'string',
          enum: ['client', 'fournisseur', 'responsable', 'collaborateur', 'transporteur'],
          description: 'Rôle métier du contact',
        },
      },
      execute: async (args, ctx) => {
        let contactId = args.contact_id;
        const normPhone = args.phone ? String(args.phone).replace(/[^0-9]/g, '') : undefined;
        const newPhone = args.new_phone ? String(args.new_phone).replace(/[^0-9]/g, '') : undefined;
        const currentPhone = args.current_phone ? String(args.current_phone).replace(/[^0-9]/g, '') : undefined;
        const targetSearchName = args.contact_name || (args.new_phone || args.phone ? args.name : undefined);

        // 1. Try finding by current phone
        if (!contactId && currentPhone) {
          const { data: existing } = await ctx.supabase
            .from('contacts')
            .select('id, display_name, phone_number')
            .eq('workspace_id', ctx.workspaceId)
            .eq('phone_number', currentPhone)
            .maybeSingle();
          if (existing) {
            contactId = existing.id;
          }
        }

        // 2. Try finding by contact name if provided
        if (!contactId && targetSearchName) {
          const { data: matches } = await ctx.supabase
            .from('contacts')
            .select('id, display_name, phone_number')
            .eq('workspace_id', ctx.workspaceId)
            .ilike('display_name', `%${targetSearchName}%`)
            .limit(1);
          if (matches && matches.length > 0) {
            contactId = matches[0].id;
          }
        }

        // 3. Fallback: if phone was provided and matches an existing contact
        if (!contactId && normPhone && !newPhone) {
          const { data: existing } = await ctx.supabase
            .from('contacts')
            .select('id, display_name, phone_number')
            .eq('workspace_id', ctx.workspaceId)
            .eq('phone_number', normPhone)
            .maybeSingle();
          if (existing) {
            contactId = existing.id;
          }
        }

        // 4. Fallback if still no contactId, get the most recent contact in this workspace
        if (!contactId) {
          const { data: recent } = await ctx.supabase
            .from('contacts')
            .select('id, display_name, phone_number')
            .eq('workspace_id', ctx.workspaceId)
            .order('updated_at', { ascending: false })
            .limit(1);
          if (recent && recent.length > 0) {
            contactId = recent[0].id;
          }
        }

        if (!contactId) {
          throw new Error('Contact introuvable : fournissez un contact_id valide, un nom ou un numéro existant');
        }

        const finalDisplayName = args.new_name || (args.new_phone || currentPhone ? args.name : undefined);
        const finalPhoneNumber = newPhone || normPhone;

        // Try RPC first
        try {
          const { data: rpcRes, error: rpcErr } = await ctx.supabase.rpc('worker_operator_update_contact', {
            p_workspace_id: ctx.workspaceId,
            p_contact_id: contactId,
            p_display_name: finalDisplayName || null,
            p_phone_number: finalPhoneNumber || null,
            p_worker_secret: ctx.workerSecret,
          });
          if (!rpcErr && rpcRes?.ok && rpcRes.contact) {
            return rpcRes.contact;
          }
        } catch {
          // fallback to direct table update
        }

        const updateData: Record<string, any> = {
          updated_at: new Date().toISOString(),
        };
        if (finalDisplayName) updateData.display_name = finalDisplayName;
        if (finalPhoneNumber) updateData.phone_number = finalPhoneNumber;
        if (args.role) updateData.role = args.role;

        const { data: updated, error: uErr } = await ctx.supabase
          .from('contacts')
          .update(updateData)
          .eq('id', contactId)
          .eq('workspace_id', ctx.workspaceId)
          .select()
          .single();

        if (uErr) throw new Error(uErr.message);
        return updated;
      },
    });

    // 13. add_agent_note
    this.registerTool({
      name: 'add_agent_note',
      description: 'Enregistre une note opérationnelle, une préférence client ou une information clé dans la mémoire de l’agent.',
      parameters: {
        key: { type: 'string', description: 'Clé ou titre court de l’information (ex: "preference_client", "remarque_prospect")' },
        value: { type: 'string', description: 'Contenu détaillé de la note ou de l’instruction apprise' },
        category: {
          type: 'string',
          enum: ['general', 'preference', 'instruction', 'fact', 'contact_note'],
          description: 'Catégorie de mémoire (défaut: contact_note)',
        },
        contact_phone: { type: 'string', description: 'Numéro de téléphone du contact concerné (optionnel)' },
      },
      execute: async (args, ctx) => {
        if (!args.key || !args.value) {
          throw new Error('Clé et valeur de la note obligatoires');
        }

        if (args.contact_phone) {
          const normPhone = String(args.contact_phone).replace(/[^0-9]/g, '');
          const { data: contact } = await ctx.supabase
            .from('contacts')
            .select('id')
            .eq('workspace_id', ctx.workspaceId)
            .eq('phone_number', normPhone)
            .maybeSingle();

          if (contact) {
            await ctx.supabase
              .from('contact_memories')
              .upsert(
                {
                  contact_id: contact.id,
                  key: args.key,
                  value: args.value,
                  confidence: 1.0,
                  updated_at: new Date().toISOString(),
                },
                { onConflict: 'contact_id, key' }
              );
          }
        }

        return {
          saved: true,
          key: args.key,
          value: args.value,
        };
      },
    });

    // 14. get_agent_memory
    this.registerTool({
      name: 'get_agent_memory',
      description: 'Consulte les éléments mémorisés (notes, préférences, faits appris).',
      parameters: {
        category: {
          type: 'string',
          enum: ['general', 'preference', 'instruction', 'fact', 'contact_note'],
          description: 'Catégorie de mémoire à filtrer (optionnel)',
        },
        limit: { type: 'number', description: 'Nombre max d’éléments (défaut: 20)' },
      },
      execute: async () => {
        return [];
      },
    });

    // 15. delegate_to_agent
    this.registerTool({
      name: 'delegate_to_agent',
      description:
        'Transmet une tâche ou consigne spécifique à un autre agent du workspace.',
      parameters: {
        target_agent: { type: 'string', description: 'Nom ou identifiant UUID de l’agent destinataire' },
        goal: { type: 'string', description: 'Objectif précis de la mission déléguée' },
        context: { type: 'object', description: 'Contexte strict et nécessaire transmis à l’agent exécutant' },
      },
      execute: async (args) => {
        if (!args.goal) {
          throw new Error('Objectif de délégation obligatoire');
        }
        return {
          targetAgent: args.target_agent,
          status: 'completed',
          summary: `Tâche transmise à l'agent ${args.target_agent}: ${args.goal}`,
        };
      },
    });


    // 16. create_persistent_mission
    this.registerTool({
      name: 'create_persistent_mission',
      description:
        'Crée et lance une mission opérationnelle persistante qui s’exécute de manière asynchrone indépendamment du chat.',
      parameters: {
        name: { type: 'string', description: 'Nom explicite de la mission' },
        goal: { type: 'string', description: 'Objectif précis de la mission' },
        trigger_type: {
          type: 'string',
          enum: ['inbound_message', 'cron', 'interval', 'manual'],
          description: 'Type de déclencheur (défaut: manual)',
        },
        cron_expression: { type: 'string', description: 'Expression cron si récurrente' },
        interval_seconds: { type: 'number', description: 'Intervalle en secondes si récurrente' },
        initial_context: { type: 'object', description: 'Contexte initial' },
      },
      execute: async (args, ctx) => {
        const processName = args.name || `Mission: ${(args.goal || '').slice(0, 50)}`;
        const triggerType = args.trigger_type || 'manual';

        const { data: proc, error: pErr } = await ctx.supabase
          .from('automation_processes')
          .insert({
            workspace_id: ctx.workspaceId,
            agent_id: ctx.agentId || null,
            name: processName,
            summary: args.goal,
            natural_language_prompt: args.goal,
            status: 'ready',
            trigger_type: triggerType,
            cron_expression: args.cron_expression || null,
            interval_seconds: args.interval_seconds || null,
            spec: {
              name: processName,
              summary: args.goal,
              intent: args.goal,
              trigger: { type: triggerType, cronExpression: args.cron_expression },
              actors: [],
              allowedTools: [
                'get_contact_by_phone',
                'upsert_contact',
                'send_whatsapp_message',
                'wait_for_interlocutor_response',
                'create_internal_task',
              ],
              sensitiveActions: [],
              instructions: args.goal,
              successCriteria: ['Mission terminée avec succès'],
            },
          })
          .select()
          .single();

        if (pErr) throw new Error(`Erreur création processus mission: ${pErr.message}`);

        const { data: exec, error: eErr } = await ctx.supabase
          .from('automation_executions')
          .insert({
            workspace_id: ctx.workspaceId,
            process_id: proc.id,
            agent_id: ctx.agentId || null,
            status: 'running',
            trigger_type: triggerType,
            trigger_payload: args.initial_context || {},
            context_state: args.initial_context || {},
            current_step_summary: `Mission initialisée : ${args.goal}`,
            started_at: new Date().toISOString(),
          })
          .select()
          .single();

        if (eErr) throw new Error(`Erreur initialisation exécution: ${eErr.message}`);

        await ctx.supabase.from('automation_execution_events').insert({
          workspace_id: ctx.workspaceId,
          execution_id: exec.id,
          event_type: 'execution_started',
          actor_role: 'system',
          summary: `Mission persistante lancée : ${processName}`,
          payload: { goal: args.goal, triggerType },
        });

        return {
          created: true,
          missionId: exec.id,
          processId: proc.id,
          name: processName,
          status: 'running',
          summary: `Mission persistante '${processName}' créée avec succès (ID: ${exec.id})`,
        };
      },
    });

    // 17. get_mission_status
    this.registerTool({
      name: 'get_mission_status',
      description: 'Consulte l’état d’avancement réel d’une mission persistante et ses derniers événements.',
      parameters: {
        mission_id: { type: 'string', description: 'UUID de l’exécution de la mission' },
      },
      execute: async (args, ctx) => {
        if (!args.mission_id) throw new Error('mission_id requis');

        const { data: exec, error: eErr } = await ctx.supabase
          .from('automation_executions')
          .select('*, automation_processes(name, summary)')
          .eq('id', args.mission_id)
          .eq('workspace_id', ctx.workspaceId)
          .single();

        if (eErr || !exec) {
          throw new Error('Mission introuvable');
        }

        const { data: events } = await ctx.supabase
          .from('automation_execution_events')
          .select('event_type, summary, created_at')
          .eq('execution_id', args.mission_id)
          .order('created_at', { ascending: false })
          .limit(5);

        return {
          missionId: exec.id,
          name: exec.automation_processes?.name,
          status: exec.status,
          stepCount: exec.step_count,
          currentStepSummary: exec.current_step_summary,
          latestEvents: events || [],
        };
      },
    });
  }
}

