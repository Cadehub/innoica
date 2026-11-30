import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getActiveWorkspaceContext } from '@/lib/workspace';
import { broadcastCampaignCreateSchema, renderTemplateText } from '@innoica/shared';


export async function GET(req: NextRequest) {
  try {
    const supabase = await createClient();
    const ctx = await getActiveWorkspaceContext(supabase);

    if (!ctx) {
      return NextResponse.json({ error: 'Non autorisé' }, { status: 401 });
    }

    const [
      { data: rawCampaigns, error: cErr },
      { data: templates, error: tErr },
      { count: optOutCount },
    ] = await Promise.all([
      supabase
        .from('broadcast_campaigns')
        .select('*, agents(name, status, whatsapp_connections(phone_number))')
        .eq('workspace_id', ctx.workspace.id)
        .order('created_at', { ascending: false }),
      supabase
        .from('message_templates')
        .select('*')
        .eq('workspace_id', ctx.workspace.id)
        .order('created_at', { ascending: false }),
      supabase
        .from('opt_out_contacts')
        .select('*', { count: 'exact', head: true })
        .eq('workspace_id', ctx.workspace.id),
    ]);

    if (cErr) throw cErr;

    const campaigns = (rawCampaigns || []).map((c: any) => ({
      ...c,
      agents: c.agents
        ? {
            name: c.agents.name,
            status: c.agents.status,
            phone_number: c.agents.whatsapp_connections?.[0]?.phone_number || undefined,
          }
        : null,
    }));

    return NextResponse.json({
      campaigns: campaigns || [],
      templates: templates || [],
      optOutCount: optOutCount || 0,
    });

  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Erreur chargement campagnes' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const ctx = await getActiveWorkspaceContext(supabase);

    if (!ctx) {
      return NextResponse.json({ error: 'Non autorisé' }, { status: 401 });
    }

    const body = await req.json();
    const normalizedBody = {
      agentId: body.agentId || body.agent_id,
      name: body.name,
      messageTemplate: body.messageTemplate || body.message_template,
      mediaUrl: body.mediaUrl || body.media_url,
      mediaType: body.mediaType || body.media_type,
      fileName: body.fileName || body.file_name,
      associatedLink: body.associatedLink || body.associated_link,
      targetType: body.targetType || body.target_type,
      targetTagIds: body.targetTagIds || body.target_tag_ids || [],
      targetContactIds: body.targetContactIds || body.target_contact_ids || [],
      targetGroupJids: body.targetGroupJids || body.target_group_jids || [],
      customRecipients: body.customRecipients || body.custom_recipients,
      delaySeconds: body.delaySeconds ?? body.delay_seconds ?? 10,
      scheduledAt: body.scheduledAt || body.scheduled_at,
    };
    const parseRes = broadcastCampaignCreateSchema.safeParse(normalizedBody);

    if (!parseRes.success) {
      return NextResponse.json(
        { error: 'Données de campagne invalides', details: parseRes.error.format() },
        { status: 400 }
      );
    }

    const payload = parseRes.data;

    // 1. Fetch opt-out phone numbers for this workspace to exclude them
    const { data: optOutRows } = await supabase
      .from('opt_out_contacts')
      .select('phone_number')
      .eq('workspace_id', ctx.workspace.id);

    const optOutSet = new Set<string>((optOutRows || []).map((o) => o.phone_number.replace(/\D/g, '')));

    // 2. Resolve audience targets
    let recipients: { phone: string; name?: string; jid?: string }[] = [];

    if (payload.targetType === 'all_contacts') {
      const { data: contacts } = await supabase
        .from('contacts')
        .select('id, phone_number, display_name, push_name')
        .eq('workspace_id', ctx.workspace.id);

      recipients = (contacts || []).map((c) => ({
        phone: c.phone_number,
        name: c.display_name || c.push_name || undefined,
        jid: c.phone_number.includes('@') ? c.phone_number : `${c.phone_number.replace(/\D/g, '')}@s.whatsapp.net`,
      }));
    } else if (payload.targetType === 'tag_filter' && payload.targetTagIds?.length) {
      const { data: mappings } = await supabase
        .from('contact_tag_mappings')
        .select('contact_id, contacts(phone_number, display_name, push_name)')
        .eq('workspace_id', ctx.workspace.id)
        .in('tag_id', payload.targetTagIds);

      const seen = new Set<string>();
      for (const m of mappings || []) {
        const c = m.contacts as any;
        if (c?.phone_number && !seen.has(c.phone_number)) {
          seen.add(c.phone_number);
          recipients.push({
            phone: c.phone_number,
            name: c.display_name || c.push_name || undefined,
            jid: c.phone_number.includes('@') ? c.phone_number : `${c.phone_number.replace(/\D/g, '')}@s.whatsapp.net`,
          });
        }
      }
    } else if (payload.targetType === 'custom_selection') {
      if (payload.targetContactIds?.length) {
        const { data: contacts } = await supabase
          .from('contacts')
          .select('id, phone_number, display_name, push_name')
          .eq('workspace_id', ctx.workspace.id)
          .in('id', payload.targetContactIds);

        recipients = (contacts || []).map((c) => ({
          phone: c.phone_number,
          name: c.display_name || c.push_name || undefined,
          jid: c.phone_number.includes('@') ? c.phone_number : `${c.phone_number.replace(/\D/g, '')}@s.whatsapp.net`,
        }));
      } else if (payload.customRecipients?.length) {
        recipients = payload.customRecipients.map((raw) => {
          const digits = raw.replace(/\D/g, '');
          return {
            phone: raw,
            jid: `${digits}@s.whatsapp.net`,
          };
        });
      }
    } else if (payload.targetType === 'groups') {
      let query = supabase
        .from('whatsapp_group_configs')
        .select('group_jid, group_name')
        .eq('workspace_id', ctx.workspace.id)
        .eq('agent_id', payload.agentId);

      if (payload.targetGroupJids?.length) {
        query = query.in('group_jid', payload.targetGroupJids);
      } else {
        query = query.eq('is_active', true);
      }

      const { data: groups } = await query;

      recipients = (groups || []).map((g) => ({
        phone: g.group_jid,
        name: g.group_name,
        jid: g.group_jid,
      }));
    }

    // Exclude opted-out recipients (for personal numbers)
    const eligibleRecipients = recipients.filter((r) => {
      const cleanDigits = r.phone.replace(/\D/g, '');
      return !optOutSet.has(cleanDigits);
    });

    if (eligibleRecipients.length === 0) {
      return NextResponse.json(
        { error: 'Aucun destinataire éligible trouvé pour cette audience (vérifiez les filtres et désabonnements).' },
        { status: 400 }
      );
    }

    // 3. Create campaign record
    const { data: campaign, error: campErr } = await supabase
      .from('broadcast_campaigns')
      .insert({
        workspace_id: ctx.workspace.id,
        agent_id: payload.agentId,
        name: payload.name,
        message_template: payload.messageTemplate,
        media_url: payload.mediaUrl || null,
        media_type: payload.mediaType || null,
        file_name: payload.fileName || null,
        associated_link: payload.associatedLink || null,
        target_type: payload.targetType,
        target_tag_ids: payload.targetTagIds || [],
        target_contact_ids: payload.targetContactIds || [],
        target_group_jids: payload.targetGroupJids || [],
        delay_seconds: payload.delaySeconds,
        scheduled_at: payload.scheduledAt || null,
        status: payload.scheduledAt ? 'scheduled' : 'draft',
        total_count: eligibleRecipients.length,
        sent_count: 0,
        failed_count: 0,
      })
      .select()
      .single();

    if (campErr) throw campErr;

    // 4. Create items queue
    const campaignItems = eligibleRecipients.map((r) => {
      const rendered = renderTemplateText(payload.messageTemplate, {
        name: r.name,
      });
      return {
        campaign_id: campaign.id,
        recipient_phone: r.phone,
        recipient_jid: r.jid || r.phone,
        recipient_name: r.name || null,
        rendered_message: rendered,
        status: 'pending',
      };
    });

    const { error: itemsErr } = await supabase
      .from('broadcast_campaign_items')
      .insert(campaignItems);

    if (itemsErr) throw itemsErr;

    return NextResponse.json({
      success: true,
      campaign,
      recipientCount: eligibleRecipients.length,
      excludedOptOutCount: recipients.length - eligibleRecipients.length,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Erreur création campagne' }, { status: 500 });
  }
}
