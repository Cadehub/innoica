import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getActiveWorkspaceContext } from '@/lib/workspace';

const WHATSAPP_WORKER_URL = process.env.WHATSAPP_WORKER_URL || 'http://localhost:4001';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: campaignId } = await params;
    const supabase = await createClient();
    const ctx = await getActiveWorkspaceContext(supabase);

    if (!ctx) {
      return NextResponse.json({ error: 'Non autorisé' }, { status: 401 });
    }

    // 1. Fetch campaign
    const { data: campaign, error: cErr } = await supabase
      .from('broadcast_campaigns')
      .select('*')
      .eq('id', campaignId)
      .eq('workspace_id', ctx.workspace.id)
      .single();

    if (cErr || !campaign) {
      return NextResponse.json({ error: 'Campagne introuvable' }, { status: 404 });
    }

    // 2. Verify WhatsApp session status before dispatching
    try {
      const statusRes = await fetch(`${WHATSAPP_WORKER_URL}/api/sessions/${campaign.agent_id}/status`, {
        signal: AbortSignal.timeout(4000),
      });
      const statusData = await statusRes.json().catch(() => ({}));
      if (!statusRes.ok || statusData?.status !== 'connected') {
        await supabase
          .from('broadcast_campaigns')
          .update({
            status: 'paused',
            error_message: 'Session WhatsApp déconnectée. Veuillez reconnecter votre appareil avant de lancer la diffusion.',
            updated_at: new Date().toISOString(),
          })
          .eq('id', campaignId);

        return NextResponse.json(
          {
            error: 'Session WhatsApp déconnectée. La campagne a été mise en pause.',
            sessionStatus: statusData?.status || 'disconnected',
          },
          { status: 503 }
        );
      }
    } catch (netErr: any) {
      return NextResponse.json(
        { error: `Serveur WhatsApp inaccessible : ${netErr.message}` },
        { status: 503 }
      );
    }

    // 3. Update campaign to in_progress
    await supabase
      .from('broadcast_campaigns')
      .update({
        status: 'in_progress',
        error_message: null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', campaignId);

    // 4. Fetch pending items (batch up to 50 items per dispatch call)
    const { data: pendingItems, error: itemsErr } = await supabase
      .from('broadcast_campaign_items')
      .select('*')
      .eq('campaign_id', campaignId)
      .eq('status', 'pending')
      .order('created_at', { ascending: true })
      .limit(50);

    if (itemsErr) throw itemsErr;

    if (!pendingItems || pendingItems.length === 0) {
      await supabase
        .from('broadcast_campaigns')
        .update({ status: 'completed', updated_at: new Date().toISOString() })
        .eq('id', campaignId);

      return NextResponse.json({ success: true, message: 'Tous les messages ont déjà été diffusés.' });
    }

    let dispatched = 0;
    let failed = 0;
    let sessionLost = false;

    for (const item of pendingItems) {
      try {
        let textToSend = item.rendered_message;
        if (campaign.associated_link && !textToSend.includes(campaign.associated_link)) {
          textToSend = `${textToSend}\n\nLien : ${campaign.associated_link}`;
        }

        const targetDestination = item.recipient_jid || item.recipient_phone;

        const sendBody: any = {
          toPhone: targetDestination,
          text: textToSend,
        };

        if (campaign.media_url) {
          sendBody.mediaUrl = campaign.media_url;
          sendBody.mediaType = campaign.media_type || 'image';
          if (campaign.file_name) sendBody.fileName = campaign.file_name;
          sendBody.caption = textToSend;
        }

        const sendRes = await fetch(`${WHATSAPP_WORKER_URL}/api/sessions/${campaign.agent_id}/send`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(sendBody),
          signal: AbortSignal.timeout(12000),
        });

        if (sendRes.ok) {
          dispatched++;
          await supabase
            .from('broadcast_campaign_items')
            .update({
              status: 'sent',
              sent_at: new Date().toISOString(),
              error_message: null,
            })
            .eq('id', item.id);
        } else {
          const errBody = await sendRes.json().catch(() => ({}));
          failed++;
          if (sendRes.status === 404 || errBody?.error?.includes('session')) {
            sessionLost = true;
          }
          await supabase
            .from('broadcast_campaign_items')
            .update({
              status: 'failed',
              error_message: errBody?.error || `HTTP ${sendRes.status}`,
            })
            .eq('id', item.id);
        }
      } catch (sendErr: any) {
        failed++;
        await supabase
          .from('broadcast_campaign_items')
          .update({
            status: 'failed',
            error_message: sendErr.message || 'Erreur réseau',
          })
          .eq('id', item.id);
      }

      if (sessionLost) {
        break;
      }

      // Small pacing delay if there are more items to send in this batch
      if (pendingItems.indexOf(item) < pendingItems.length - 1) {
        await new Promise((r) => setTimeout(r, Math.min(campaign.delay_seconds * 1000, 2000)));
      }
    }

    // 5. Update counts
    const [{ count: remainingCount }, { count: totalSent }, { count: totalFailed }] = await Promise.all([
      supabase
        .from('broadcast_campaign_items')
        .select('*', { count: 'exact', head: true })
        .eq('campaign_id', campaignId)
        .eq('status', 'pending'),
      supabase
        .from('broadcast_campaign_items')
        .select('*', { count: 'exact', head: true })
        .eq('campaign_id', campaignId)
        .eq('status', 'sent'),
      supabase
        .from('broadcast_campaign_items')
        .select('*', { count: 'exact', head: true })
        .eq('campaign_id', campaignId)
        .eq('status', 'failed'),
    ]);

    const newStatus = sessionLost
      ? 'paused'
      : (remainingCount || 0) === 0
      ? 'completed'
      : 'in_progress';

    await supabase
      .from('broadcast_campaigns')
      .update({
        status: newStatus,
        sent_count: totalSent || 0,
        failed_count: totalFailed || 0,
        error_message: sessionLost ? 'Session WhatsApp perdue en cours de diffusion.' : null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', campaignId);

    return NextResponse.json({
      success: true,
      batchDispatched: dispatched,
      batchFailed: failed,
      remainingCount: remainingCount || 0,
      totalSent: totalSent || 0,
      campaignStatus: newStatus,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Erreur diffusion campagne' }, { status: 500 });
  }
}
