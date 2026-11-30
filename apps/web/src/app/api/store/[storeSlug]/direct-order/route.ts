import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { notifyMerchantOfOrder } from '@/lib/order-notifications';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ storeSlug: string }> }
) {
  try {
    const { storeSlug } = await params;
    const body = await request.json().catch(() => ({}));

    const supabase = await createClient();

    // 1. Fetch store settings (notification_phone / order_notification_phone)
    const { data: store, error: storeErr } = await supabase
      .from('store_settings')
      .select('id, workspace_id, store_name, notification_phone, builder_layout')
      .eq('store_slug', storeSlug)
      .eq('is_active', true)
      .maybeSingle();

    if (storeErr || !store) {
      return NextResponse.json(
        { success: false, error: 'Boutique introuvable ou inactive' },
        { status: 404 }
      );
    }

    const customerName = String(body.customerName || 'Client Site Web').trim().slice(0, 80);
    const customerPhone = body.customerPhone ? String(body.customerPhone).replace(/[^\d+]/g, '').slice(0, 30) : 'WhatsApp';

    // Parse items
    let items = Array.isArray(body.items) && body.items.length > 0 ? body.items : [];
    if (items.length === 0 && (body.productTitle || body.title)) {
      items = [
        {
          productId: body.productId || null,
          title: body.productTitle || body.title || 'Article commandé',
          priceXaf: Number(body.priceXaf || body.price || 0),
          quantity: Number(body.quantity || 1),
        },
      ];
    }

    const totalAmount = items.reduce(
      (sum: number, it: any) => sum + Number(it.priceXaf || 0) * Number(it.quantity || 1),
      0
    );

    // Generate unique order number CMD-YYYYMMDD-XXXX
    const datePrefix = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const randSuffix = Math.random().toString(36).substring(2, 6).toUpperCase();
    const orderNumber = `CMD-${datePrefix}-${randSuffix}`;

    // 2. Insert into store_orders
    const { data: newOrder, error: orderErr } = await supabase
      .from('store_orders')
      .insert({
        workspace_id: store.workspace_id,
        order_number: orderNumber,
        customer_name: customerName,
        customer_phone: customerPhone,
        delivery_address: 'En attente de confirmation via WhatsApp',
        delivery_method: 'delivery',
        subtotal_xaf: totalAmount,
        total_amount_xaf: totalAmount,
        payment_method: 'cash_on_delivery',
        payment_status: 'pending_verification',
        order_status: 'pending',
        notes: 'Commande passée directement depuis le site web via WhatsApp',
        metadata: {
          source: 'whatsapp_direct_button',
          storeSlug,
          userAgent: request.headers.get('user-agent') || 'browser',
        },
      })
      .select('id, order_number')
      .single();

    if (orderErr || !newOrder) {
      console.error('[Direct-Order] Erreur insertion commande:', orderErr);
      return NextResponse.json(
        { success: false, error: orderErr?.message || 'Erreur lors de l’enregistrement' },
        { status: 500 }
      );
    }

    // 3. Insert items
    if (items.length > 0) {
      const orderItems = items.map((it: any) => ({
        order_id: newOrder.id,
        product_id: it.productId && /^[0-9a-f-]{36}$/i.test(it.productId) ? it.productId : null,
        product_title: String(it.title || 'Article').slice(0, 120),
        quantity: Math.max(1, Number(it.quantity || 1)),
        unit_price_xaf: Math.max(0, Number(it.priceXaf || 0)),
        total_price_xaf: Math.max(0, Number(it.priceXaf || 0)) * Math.max(1, Number(it.quantity || 1)),
      }));

      await supabase.from('store_order_items').insert(orderItems);
    }

    return NextResponse.json({
      success: true,
      orderNumber: newOrder.order_number,
      orderId: newOrder.id,
    });
  } catch (err: any) {
    console.error('[Direct-Order] Exception:', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
