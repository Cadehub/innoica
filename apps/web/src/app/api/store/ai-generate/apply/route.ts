// ====================================================================
// INNOICA WhatsApp Agent Studio — AI Store Generator Apply API
// Persists and publishes generated store settings, categories, products,
// and delivery zones directly to Supabase multi-tenant schema.
// ====================================================================

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getActiveWorkspaceContext } from '@/lib/workspace';
import { isReservedStoreSlug } from '@innoica/shared';
import type { GeneratedStorePayload } from '../route';

export async function POST(request: Request) {
  const supabase = await createClient();
  const ctx = await getActiveWorkspaceContext(supabase);

  if (!ctx) {
    return NextResponse.json({ error: 'Non authentifié ou workspace introuvable' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const payload = body.store as GeneratedStorePayload;
    const shouldPublish = body.publish !== false;

    if (!payload || !payload.storeName || !payload.storeSlug) {
      return NextResponse.json({ error: 'Données de boutique incomplètes.' }, { status: 400 });
    }

    // Sanitize and validate slug
    let cleanSlug = payload.storeSlug
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48);

    if (!cleanSlug || cleanSlug.length < 2 || isReservedStoreSlug(cleanSlug)) {
      cleanSlug = `boutique-${ctx.workspace.id.slice(0, 8)}`;
    }

    const themeColor = payload.themeColor || '#059669';

    // 1. Build standard 5-section builder_layout
    const builderSections = [
      {
        id: 'sec-hero-ai',
        type: 'hero',
        visible: true,
        order: 0,
        settings: {
          title: payload.hero?.title || payload.storeName,
          subtitle: payload.hero?.subtitle || payload.tagline || payload.description,
          badgeText: payload.hero?.badgeText || 'Vitrine Officielle 2026',
          ctaText: payload.hero?.ctaText || 'Découvrir le catalogue',
          ctaLink: '#catalog',
        },
      },
      {
        id: 'sec-features-ai',
        type: 'features_banner',
        visible: true,
        order: 1,
        settings: {},
      },
      {
        id: 'sec-catalog-ai',
        type: 'catalog_grid',
        visible: true,
        order: 2,
        settings: {
          title: 'Notre Catalogue',
          subtitle: 'Sélectionnez vos articles et commandez en direct',
          itemsLimit: 24,
          showCategoriesFilter: true,
        },
      },
      {
        id: 'sec-about-ai',
        type: 'about',
        visible: true,
        order: 3,
        settings: {
          title: payload.about?.title || `À Propos de ${payload.storeName}`,
          body: payload.about?.body || payload.description,
          locationText: payload.about?.locationText || 'Douala & Yaoundé, Cameroun',
        },
      },
      {
        id: 'sec-footer-ai',
        type: 'footer',
        visible: true,
        order: 4,
        settings: {
          copyright: `© ${new Date().getFullYear()} ${payload.storeName}. Tous droits réservés.`,
          contactAddress: payload.about?.locationText || 'Cameroun',
        },
      },
    ];

    const builderLayout = {
      themeColor,
      sections: builderSections,
      announcement: {
        enabled: Boolean(payload.announcement),
        text: payload.announcement || 'Livraison express à Douala & Yaoundé • Retrait en boutique disponible',
      },
      whatsappPhone: payload.whatsappPhone || undefined,
    };

    // 2. Upsert store_settings for this workspace
    const { data: existingStore } = await supabase
      .from('store_settings')
      .select('id, store_slug')
      .eq('workspace_id', ctx.workspace.id)
      .maybeSingle();

    let finalStoreSlug = cleanSlug;

    if (existingStore) {
      // Keep existing slug if collision prevention or update to new slug
      const slugToUse = cleanSlug === existingStore.store_slug ? existingStore.store_slug : cleanSlug;
      const { data: updatedStore, error: updateErr } = await supabase
        .from('store_settings')
        .update({
          store_name: payload.storeName,
          store_slug: slugToUse,
          description: payload.description || payload.tagline,
          theme_color: themeColor,
          currency: 'XAF',
          whatsapp_phone: payload.whatsappPhone || null,
          is_active: shouldPublish,
          builder_layout: builderLayout,
        })
        .eq('id', existingStore.id)
        .select()
        .single();

      if (updateErr) {
        // Fallback to original slug if new slug taken
        await supabase
          .from('store_settings')
          .update({
            store_name: payload.storeName,
            description: payload.description || payload.tagline,
            theme_color: themeColor,
            currency: 'XAF',
            whatsapp_phone: payload.whatsappPhone || null,
            is_active: shouldPublish,
            builder_layout: builderLayout,
          })
          .eq('id', existingStore.id);
        finalStoreSlug = existingStore.store_slug;
      } else {
        finalStoreSlug = updatedStore.store_slug;
      }
    } else {
      const { data: createdStore, error: createErr } = await supabase
        .from('store_settings')
        .insert({
          workspace_id: ctx.workspace.id,
          store_name: payload.storeName,
          store_slug: cleanSlug,
          description: payload.description || payload.tagline,
          theme_color: themeColor,
          currency: 'XAF',
          whatsapp_phone: payload.whatsappPhone || null,
          is_active: shouldPublish,
          builder_layout: builderLayout,
        })
        .select()
        .single();

      if (createErr) {
        finalStoreSlug = `${cleanSlug.slice(0, 40)}-${ctx.workspace.id.slice(0, 6)}`;
        await supabase.from('store_settings').insert({
          workspace_id: ctx.workspace.id,
          store_name: payload.storeName,
          store_slug: finalStoreSlug,
          description: payload.description || payload.tagline,
          theme_color: themeColor,
          currency: 'XAF',
          whatsapp_phone: payload.whatsappPhone || null,
          is_active: shouldPublish,
          builder_layout: builderLayout,
        });
      } else {
        finalStoreSlug = createdStore.store_slug;
      }
    }

    // 3. Upsert product categories
    const categoryMap = new Map<string, string>(); // slug -> categoryId
    const categoriesToInsert = payload.categories || [];

    for (let i = 0; i < categoriesToInsert.length; i++) {
      const cat = categoriesToInsert[i];
      const catSlug = cat.slug || `cat-${i + 1}`;

      const { data: existingCat } = await supabase
        .from('product_categories')
        .select('id')
        .eq('workspace_id', ctx.workspace.id)
        .eq('slug', catSlug)
        .maybeSingle();

      if (existingCat) {
        await supabase
          .from('product_categories')
          .update({
            name: cat.name,
            description: cat.description || null,
            display_order: i,
            is_active: true,
          })
          .eq('id', existingCat.id);
        categoryMap.set(catSlug, existingCat.id);
      } else {
        const { data: newCat } = await supabase
          .from('product_categories')
          .insert({
            workspace_id: ctx.workspace.id,
            name: cat.name,
            slug: catSlug,
            description: cat.description || null,
            display_order: i,
            is_active: true,
          })
          .select('id')
          .single();

        if (newCat) {
          categoryMap.set(catSlug, newCat.id);
        }
      }
    }

    // 4. Upsert products
    const productsToInsert = payload.products || [];
    for (let j = 0; j < productsToInsert.length; j++) {
      const prod = productsToInsert[j];
      const prodSlug = prod.slug || `produit-${j + 1}-${Date.now().toString().slice(-4)}`;
      const catId = categoryMap.get(prod.categorySlug) || null;

      const { data: existingProd } = await supabase
        .from('products')
        .select('id')
        .eq('workspace_id', ctx.workspace.id)
        .eq('slug', prodSlug)
        .maybeSingle();

      const productPayload = {
        workspace_id: ctx.workspace.id,
        category_id: catId,
        title: prod.title,
        slug: prodSlug,
        description: prod.description || null,
        base_price_xaf: Math.max(0, Math.round(prod.basePriceXaf)),
        compare_at_price_xaf: prod.compareAtPriceXaf ? Math.max(0, Math.round(prod.compareAtPriceXaf)) : null,
        images: Array.isArray(prod.images) && prod.images.length > 0 ? prod.images : [],
        stock_quantity: Math.max(0, prod.stockQuantity ?? 10),
        track_stock: true,
        is_active: true,
        is_featured: prod.isFeatured ?? j < 3,
      };

      if (existingProd) {
        await supabase
          .from('products')
          .update(productPayload)
          .eq('id', existingProd.id);
      } else {
        await supabase
          .from('products')
          .insert(productPayload);
      }
    }

    // 5. Upsert delivery zones
    const zonesToInsert = payload.deliveryZones || [];
    for (const zone of zonesToInsert) {
      const { data: existingZone } = await supabase
        .from('delivery_zones')
        .select('id')
        .eq('workspace_id', ctx.workspace.id)
        .eq('name', zone.name)
        .maybeSingle();

      if (existingZone) {
        await supabase
          .from('delivery_zones')
          .update({
            fee_xaf: Math.max(0, Math.round(zone.feeXaf)),
            estimated_delivery_time: zone.estimatedDeliveryTime || null,
            allows_pickup: Boolean(zone.allowsPickup),
            is_active: true,
          })
          .eq('id', existingZone.id);
      } else {
        await supabase
          .from('delivery_zones')
          .insert({
            workspace_id: ctx.workspace.id,
            name: zone.name,
            fee_xaf: Math.max(0, Math.round(zone.feeXaf)),
            estimated_delivery_time: zone.estimatedDeliveryTime || null,
            allows_pickup: Boolean(zone.allowsPickup),
            is_active: true,
          });
      }
    }

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
    const publicStoreUrl = `${appUrl}/store/${finalStoreSlug}`;

    return NextResponse.json({
      success: true,
      storeSlug: finalStoreSlug,
      publicStoreUrl,
    });
  } catch (err: any) {
    console.error('[AI-Store-Apply] Erreur:', err);
    return NextResponse.json({ error: err?.message || 'Erreur lors de l’application de la boutique' }, { status: 500 });
  }
}
