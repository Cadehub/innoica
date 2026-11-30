import { getAfricaDoualaDateString } from '@innoica/shared';
import { createClient } from '@/lib/supabase/server';
import { getActiveWorkspaceContext } from '@/lib/workspace';
import { InboxClient } from './inbox-client';

export default async function ConversationsPage() {
  const supabase = await createClient();
  const ctx = await getActiveWorkspaceContext(supabase);
  if (!ctx) return null;

  const todayDouala = getAfricaDoualaDateString();

  const [
    { data: conversations, error: convErr },
    { data: reservations },
    { data: agents, error: agentsErr },
    { data: groupConfigs },
    { data: contactTags },
    { data: contactTagMappings },
    { data: messageTags },
  ] = await Promise.all([
    supabase
      .from('conversations')
      .select('*, contacts(*), agents!inner(id, name, workspace_id, status, whatsapp_connections(phone_number))')
      .eq('agents.workspace_id', ctx.workspace.id)
      .order('last_message_at', { ascending: false, nullsFirst: false })
      .limit(100),
    supabase
      .from('quota_reply_reservations')
      .select('conversation_id')
      .eq('workspace_id', ctx.workspace.id)
      .eq('period_date', todayDouala)
      .eq('status', 'confirmed'),
    supabase
      .from('agents')
      .select('id, name, status, whatsapp_connections(phone_number)')
      .eq('workspace_id', ctx.workspace.id)
      .order('name'),
    supabase
      .from('whatsapp_group_configs')
      .select('group_jid, group_name, is_active, monitor_mode')
      .eq('workspace_id', ctx.workspace.id),
    supabase
      .from('contact_tags')
      .select('*')
      .eq('workspace_id', ctx.workspace.id)
      .order('name'),
    supabase
      .from('contact_tag_mappings')
      .select('*')
      .eq('workspace_id', ctx.workspace.id),
    supabase
      .from('message_tags')
      .select('*')
      .eq('workspace_id', ctx.workspace.id)
      .order('name'),
  ]);

  if (convErr) console.error('[ConversationsPage] Error loading conversations:', convErr.message);
  if (agentsErr) console.error('[ConversationsPage] Error loading agents:', agentsErr.message);

  const groupNameMap: Record<string, string> = {};
  for (const g of groupConfigs || []) {
    if (g.group_jid && g.group_name) {
      groupNameMap[g.group_jid] = g.group_name;
    }
  }

  const formattedConversations = (conversations || []).map((c: any) => {
    const contactPhone = c.contacts?.phone_number || '';
    const isGroup = contactPhone.includes('@g.us') || contactPhone.includes('-');
    const groupName = isGroup && groupNameMap[contactPhone] ? groupNameMap[contactPhone] : undefined;
    return {
      ...c,
      contacts: c.contacts
        ? {
            ...c.contacts,
            display_name: c.contacts.display_name || groupName || (isGroup ? 'Groupe WhatsApp' : undefined),
          }
        : null,
      agents: c.agents
        ? {
            id: c.agents.id,
            name: c.agents.name,
            status: c.agents.status,
            workspace_id: c.agents.workspace_id,
            phone_number: c.agents.whatsapp_connections?.[0]?.phone_number || undefined,
          }
        : null,
    };
  });

  const formattedAgents = (agents || []).map((ag: any) => ({
    id: ag.id,
    name: ag.name,
    status: ag.status,
    phone_number: ag.whatsapp_connections?.[0]?.phone_number || undefined,
  }));

  const replyCountsByConv: Record<string, number> = {};
  for (const r of reservations || []) {
    if (r.conversation_id) {
      replyCountsByConv[r.conversation_id] = (replyCountsByConv[r.conversation_id] || 0) + 1;
    }
  }

  return (
    <InboxClient
      workspaceId={ctx.workspace.id}
      initialConversations={formattedConversations}
      initialReplyCounts={replyCountsByConv}
      workspaceAgents={formattedAgents}
      initialContactTags={contactTags || []}
      initialContactMappings={contactTagMappings || []}
      initialMessageTags={messageTags || []}
      planSlug={ctx.quota?.planSlug || 'free'}
      maxRepliesPerConv={ctx.quota?.maxDailyBotRepliesPerConv ?? null}
      maxNewConvs={ctx.quota?.maxDailyNewConversations ?? null}
      usedNewConvs={ctx.quota?.dailyNewConversationsUsed ?? 0}
    />
  );
}
