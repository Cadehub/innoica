import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getActiveWorkspaceContext } from '@/lib/workspace';
import { assertCommerceApiAccess } from '@/lib/feature-gating';
import { slugRegex, isReservedStoreSlug } from '@innoica/shared';
import { sanitizeText, sanitizeUrl } from '@/lib/sanitize-builder';

export async function GET() {
  try {
    const supabase = await createClient();
    const ctx = await getActiveWorkspaceContext(supabase);
    if (!ctx || !ctx.workspace) {
      return NextResponse.json({ success: false, error: 'Non authentifié' }, { status: 401 });
    }

    const { data: store, error } = await supabase
      .from('store_settings')
      .select('*')
      .eq('workspace_id', ctx!.workspace.id)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 400 });
    }

    if (store) {
      const layout = (store.builder_layout as Record<string, unknown>) || {};
      store.order_mode = store.order_mode || layout.order_mode || 'whatsapp_direct';
      store.order_fields = store.order_fields || layout.order_fields || ['name', 'phone', 'city_address', 'notes'];
      store.order_notification_phone = store.order_notification_phone || store.notification_phone || layout.order_notification_phone || null;
      store.order_escalation_enabled = store.order_escalation_enabled ?? layout.order_escalation_enabled ?? true;
      store.whatsapp_chat_recipient = store.whatsapp_chat_recipient || layout.whatsapp_chat_recipient || 'ai_agent';
    }

    return NextResponse.json({ success: true, store: store || null });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const supabase = await createClient();
    const ctx = await getActiveWorkspaceContext(supabase);
    if (!ctx || !ctx.workspace) {
      return NextResponse.json({ success: false, error: 'Non authentifié' }, { status: 401 });
    }

    const body = await request.json();
    const {
      storeName,
      storeSlug,
      description,
      logoUrl,
      bannerUrl,
      currency,
      isActive,
      orderMode,
      orderFields,
      orderNotificationPhone,
      orderEscalationEnabled,
      whatsappChatRecipient,
      themeColor,
    } = body;

    const cleanName = sanitizeText(storeName);
    if (!cleanName || cleanName.length < 2) {
      return NextResponse.json(
        { success: false, error: 'Le nom de la boutique doit comporter au moins 2 caractères' },
        { status: 400 }
      );
    }

    const cleanSlug = (storeSlug || '').trim().toLowerCase();
    if (!cleanSlug || cleanSlug.length < 2) {
      return NextResponse.json(
        { success: false, error: 'Le slug de la boutique doit comporter au moins 2 caractères' },
        { status: 400 }
      );
    }

    if (!slugRegex.test(cleanSlug)) {
      return NextResponse.json(
        {
          success: false,
          error: 'Le lien ne doit comporter que des lettres minuscules, chiffres et tirets',
        },
        { status: 400 }
      );
    }

    if (isReservedStoreSlug(cleanSlug)) {
      return NextResponse.json(
        {
          success: false,
          error: 'Ce nom de boutique est réservé par la plateforme INNOICA.',
        },
        { status: 400 }
      );
    }

    const cleanDescription = description ? sanitizeText(description) : null;
    const cleanLogoUrl = logoUrl && String(logoUrl).trim() ? sanitizeUrl(String(logoUrl), '') || null : null;
    const cleanBannerUrl = bannerUrl && String(bannerUrl).trim() ? sanitizeUrl(String(bannerUrl), '') || null : null;

    // Milestone 5 — merchant WhatsApp notification number (optional)
    const hasNotifPhone = Object.prototype.hasOwnProperty.call(body, 'notificationPhone');
    let cleanNotifPhone: string | null = null;
    if (hasNotifPhone && body.notificationPhone) {
      cleanNotifPhone = String(body.notificationPhone).replace(/[\s.()-]/g, '').trim();
      if (!/^\+?[0-9]{8,15}$/.test(cleanNotifPhone)) {
        return NextResponse.json(
          {
            success: false,
            error: 'Numéro de notification invalide (format international, ex: +237690000000)',
          },
          { status: 400 }
        );
      }
    }
    const notifyOnNewOrder =
      typeof body.notifyOnNewOrder === 'boolean' ? body.notifyOnNewOrder : undefined;

    // Order notification phone
    const hasOrderNotifPhone = orderNotificationPhone !== undefined;
    let cleanOrderNotifPhone: string | null = null;
    if (orderNotificationPhone) {
      cleanOrderNotifPhone = String(orderNotificationPhone).replace(/[\s.()-]/g, '').trim();
    }

    // Clean theme color
    const cleanThemeColor = themeColor && /^#[0-9a-fA-F]{6}$/.test(themeColor) ? themeColor : undefined;

    // Retrieve existing builder_layout to ensure resilient JSONB fallback
    const { data: existingStore } = await supabase
      .from('store_settings')
      .select('builder_layout, notification_phone')
      .eq('workspace_id', ctx!.workspace.id)
      .maybeSingle();

    const targetRecipient = whatsappChatRecipient === 'merchant' ? 'merchant' : 'ai_agent';

    const mergedLayout = {
      ...((existingStore?.builder_layout as Record<string, unknown>) || {}),
      order_mode: orderMode === 'checkout_cart' ? 'checkout_cart' : 'whatsapp_direct',
      order_fields: Array.isArray(orderFields) ? orderFields : ['name', 'phone', 'city_address', 'notes'],
      order_notification_phone: cleanOrderNotifPhone || cleanNotifPhone,
      order_escalation_enabled: orderEscalationEnabled !== undefined ? Boolean(orderEscalationEnabled) : true,
      whatsapp_chat_recipient: targetRecipient,
    };

    const payload: Record<string, unknown> = {
      workspace_id: ctx!.workspace.id,
      store_name: cleanName,
      store_slug: cleanSlug,
      description: cleanDescription,
      logo_url: cleanLogoUrl,
      banner_url: cleanBannerUrl,
      currency: currency || 'XAF',
      is_active: typeof isActive === 'boolean' ? isActive : true,
      builder_layout: mergedLayout,
      notification_phone: cleanOrderNotifPhone || cleanNotifPhone,
      updated_at: new Date().toISOString(),
    };
    if (cleanThemeColor) payload.theme_color = cleanThemeColor;
    if (hasNotifPhone || cleanOrderNotifPhone) payload.notification_phone = cleanOrderNotifPhone || cleanNotifPhone;
    if (notifyOnNewOrder !== undefined) payload.notify_on_new_order = notifyOnNewOrder;

    // Attempt upsert with extra columns first
    let { data: updated, error } = await supabase
      .from('store_settings')
      .upsert(
        {
          ...payload,
          order_mode: orderMode === 'checkout_cart' ? 'checkout_cart' : 'whatsapp_direct',
          order_fields: Array.isArray(orderFields) ? orderFields : ['name', 'phone', 'city_address', 'notes'],
          order_notification_phone: cleanOrderNotifPhone || cleanNotifPhone,
          order_escalation_enabled: orderEscalationEnabled !== undefined ? Boolean(orderEscalationEnabled) : true,
        },
        { onConflict: 'workspace_id' }
      )
      .select()
      .single();

    // If columns do not exist in database yet, retry with payload containing JSONB fallback
    if (error && error.message && error.message.includes('column')) {
      const fallbackResult = await supabase
        .from('store_settings')
        .upsert(payload, { onConflict: 'workspace_id' })
        .select()
        .single();
      updated = fallbackResult.data;
      error = fallbackResult.error;
    }

    if (error) {
      // Postgres unique violation code 23505
      if (error.code === '23505') {
        return NextResponse.json(
          {
            success: false,
            error: 'Ce lien de boutique est déjà réservé par un autre commerçant. Veuillez en choisir un autre.',
          },
          { status: 409 }
        );
      }
      return NextResponse.json({ success: false, error: error.message }, { status: 400 });
    }

    revalidatePath(`/fr/store/${cleanSlug}`);
    revalidatePath(`/en/store/${cleanSlug}`);

    return NextResponse.json({ success: true, store: updated });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
