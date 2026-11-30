import { createClient } from '@/lib/supabase/server';
import { getActiveWorkspaceContext } from '@/lib/workspace';
import { CampaignsClient } from './campaigns-client';

export default async function CampaignsPage() {
  const supabase = await createClient();
  const ctx = await getActiveWorkspaceContext(supabase);
  if (!ctx) return null;

  const [
    { data: rawAgents },
    { data: rawCampaigns },
    { data: templates },
    { data: contactTags },
    { count: optOutCount },
    { data: rawContacts },
    { data: rawGroups },
  ] = await Promise.all([
    supabase
      .from('agents')
      .select('id, name, status, whatsapp_connections(phone_number)')
      .eq('workspace_id', ctx.workspace.id)
      .order('name'),
    supabase
      .from('broadcast_campaigns')
      .select('*, agents(name, status, whatsapp_connections(phone_number))')
      .eq('workspace_id', ctx.workspace.id)
      .order('created_at', { ascending: false })
      .limit(100),
    supabase
      .from('message_templates')
      .select('*')
      .eq('workspace_id', ctx.workspace.id)
      .order('created_at', { ascending: false }),
    supabase
      .from('contact_tags')
      .select('*')
      .eq('workspace_id', ctx.workspace.id)
      .order('name'),
    supabase
      .from('opt_out_contacts')
      .select('*', { count: 'exact', head: true })
      .eq('workspace_id', ctx.workspace.id),
    supabase
      .from('contacts')
      .select('id, phone_number, display_name, push_name')
      .eq('workspace_id', ctx.workspace.id)
      .order('created_at', { ascending: false })
      .limit(500),
    supabase
      .from('whatsapp_group_configs')
      .select('group_jid, group_name, agent_id, is_active')
      .eq('workspace_id', ctx.workspace.id)
      .order('group_name'),
  ]);

  const agents = (rawAgents || []).map((ag: any) => ({
    id: ag.id,
    name: ag.name,
    status: ag.status,
    phone_number: ag.whatsapp_connections?.[0]?.phone_number || undefined,
  }));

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

  return (
    <CampaignsClient
      workspaceId={ctx.workspace.id}
      agents={agents}
      initialCampaigns={campaigns}
      initialTemplates={templates || []}
      contactTags={contactTags || []}
      optOutCount={optOutCount || 0}
      contacts={rawContacts || []}
      groups={rawGroups || []}
    />
  );
}
