// ====================================================================
// INNOICA — Merchant WhatsApp notification for new store orders (Milestone 5)
// Best-effort and idempotent: never throws, never blocks the checkout.
// ====================================================================

import type { SupabaseClient } from '@supabase/supabase-js';

const SEND_TIMEOUT_MS = 8000;

export interface MerchantNotifyResult {
  sent: boolean;
  reason?: string;
}

export async function notifyMerchantOfOrder(
  supabase: SupabaseClient,
  orderId: string
): Promise<MerchantNotifyResult> {
  try {
    const workerSecret = process.env.WORKER_INTERNAL_SECRET;
    const workerUrl = process.env.WHATSAPP_WORKER_URL;
    if (!workerSecret || !workerUrl || !orderId) {
      return { sent: false, reason: 'not_configured' };
    }

    const { data, error } = await supabase.rpc('worker_get_order_notification', {
      p_order_id: orderId,
      p_worker_secret: workerSecret,
    });
    let agentId = data?.agentId;
    let toPhone = data?.toPhone;
    let notifText = data?.text;

    // Direct fallback if RPC is disabled by entitlement or failed
    if (!data?.send || !toPhone || !agentId) {
      const { data: order } = await supabase
        .from('store_orders')
        .select('id, workspace_id, order_number, customer_name, customer_phone, total_amount_xaf')
        .eq('id', orderId)
        .maybeSingle();

      if (!order) return { sent: false, reason: 'order_not_found' };

      const { data: store } = await supabase
        .from('store_settings')
        .select('store_name, notification_phone, order_notification_phone, builder_layout')
        .eq('workspace_id', order.workspace_id)
        .maybeSingle();

      const layout = (store?.builder_layout as Record<string, unknown>) || {};
      const rawPhone = (store?.order_notification_phone || store?.notification_phone || layout.order_notification_phone || layout.notification_phone) as string | null;

      if (!rawPhone) return { sent: false, reason: 'no_manager_phone' };

      const digits = rawPhone.replace(/\D/g, '');
      toPhone = digits.length === 9 && digits.startsWith('6') ? `237${digits}` : digits;

      const { data: conn } = await supabase
        .from('whatsapp_connections')
        .select('agent_id')
        .eq('workspace_id', order.workspace_id)
        .eq('status', 'connected')
        .limit(1)
        .maybeSingle();

      agentId = conn?.agent_id;
      if (!agentId) return { sent: false, reason: 'no_connected_agent' };

      notifText = `[INNOICA COMMANDE] Nouvelle commande ${order.order_number} reçue !\nBoutique : ${store?.store_name || 'Boutique'}\nClient : ${order.customer_name} (${order.customer_phone})\nMontant : ${Math.round(order.total_amount_xaf || 0).toLocaleString('fr-FR')} FCFA`;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS);
    try {
      const res = await fetch(`${workerUrl}/api/sessions/${agentId}/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ toPhone, text: notifText }),
        signal: controller.signal,
      });
      if (!res.ok) {
        return { sent: false, reason: `worker_http_${res.status}` };
      }
    } finally {
      clearTimeout(timer);
    }

    await supabase.rpc('worker_mark_order_notified', {
      p_order_id: orderId,
      p_worker_secret: workerSecret,
    });
    return { sent: true };
  } catch (err: any) {
    console.warn('[order-notifications] échec notification marchand:', err?.message);
    return { sent: false, reason: err?.message || 'exception' };
  }
}
