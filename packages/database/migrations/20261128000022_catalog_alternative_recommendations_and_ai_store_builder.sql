-- ====================================================================
-- INNOICA WhatsApp Agent Studio — Migration
-- 20261128000022_catalog_alternative_recommendations_and_ai_store_builder.sql
-- Out-of-Stock Alternative Recommendations & AI Mini-Store Generation
-- ====================================================================

-- 1. Ensure whatsapp_phone column exists on store_settings
ALTER TABLE public.store_settings
    ADD COLUMN IF NOT EXISTS whatsapp_phone TEXT;

-- 2. Enhanced worker_get_catalog_context:
--    Returns active products with images, category_id, category_name, and track_stock
--    Provides both in-stock and out-of-stock products for intelligent alternative recommendation
CREATE OR REPLACE FUNCTION public.worker_get_catalog_context(
    p_workspace_id UUID,
    p_query TEXT DEFAULT NULL,
    p_limit INT DEFAULT 35,
    p_worker_secret TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
    v_ent JSONB;
    v_store RECORD;
    v_limit INT := LEAST(GREATEST(COALESCE(p_limit, 35), 1), 60);
    v_terms TEXT[];
    v_products JSONB;
    v_zones JSONB;
BEGIN
    IF NOT private.is_authorized_worker(p_worker_secret) THEN
        RAISE EXCEPTION 'Unauthorized worker access';
    END IF;

    v_ent := public.resolve_store_entitlement(p_workspace_id);
    IF COALESCE((v_ent->>'ecommerce')::boolean, FALSE) = FALSE THEN
        RETURN jsonb_build_object('ok', TRUE, 'enabled', FALSE);
    END IF;

    SELECT store_slug, store_name, currency, whatsapp_phone INTO v_store
    FROM public.store_settings
    WHERE workspace_id = p_workspace_id AND is_active = TRUE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', TRUE, 'enabled', FALSE);
    END IF;

    -- Keyword terms (>= 3 chars, max 8) used for ranking
    SELECT COALESCE(array_agg(t), '{}') INTO v_terms
    FROM (
        SELECT DISTINCT lower(w) AS t
        FROM regexp_split_to_table(COALESCE(p_query, ''), '[^[:alnum:]À-ÿ]+') AS w
        WHERE length(w) >= 3
        LIMIT 8
    ) s;

    SELECT COALESCE(jsonb_agg(row_to_json(r)), '[]'::jsonb) INTO v_products
    FROM (
        SELECT
            p.id,
            p.title,
            p.slug,
            left(COALESCE(p.description, ''), 280) AS description,
            p.base_price_xaf AS price_xaf,
            p.compare_at_price_xaf,
            p.track_stock,
            p.is_active AS is_available,
            p.is_active,
            CASE WHEN p.track_stock THEN p.stock_quantity ELSE NULL END AS stock_quantity,
            (NOT p.track_stock) OR p.stock_quantity > 0 AS in_stock,
            COALESCE(p.images, '{}'::text[]) AS images,
            p.category_id,
            (SELECT c.name FROM public.product_categories c WHERE c.id = p.category_id) AS category_name,
            (
                SELECT COALESCE(jsonb_agg(jsonb_build_object(
                    'title', v.title,
                    'price_xaf', v.price_xaf,
                    'in_stock', (NOT v.track_stock) OR v.stock_quantity > 0
                ) ORDER BY v.price_xaf), '[]'::jsonb)
                FROM public.product_variants v
                WHERE v.product_id = p.id AND v.is_active = TRUE
            ) AS variants
        FROM public.products p
        WHERE p.workspace_id = p_workspace_id AND p.is_active = TRUE
        ORDER BY
            (
                SELECT COUNT(*) FROM unnest(v_terms) t
                WHERE lower(p.title || ' ' || COALESCE(p.description, '')) LIKE '%' || t || '%'
            ) DESC,
            ((NOT p.track_stock) OR p.stock_quantity > 0) DESC,
            p.is_featured DESC,
            p.updated_at DESC
        LIMIT v_limit
    ) r;

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'name', z.name,
        'fee_xaf', z.fee_xaf,
        'eta', z.estimated_delivery_time,
        'allows_pickup', z.allows_pickup
    ) ORDER BY z.fee_xaf), '[]'::jsonb) INTO v_zones
    FROM public.delivery_zones z
    WHERE z.workspace_id = p_workspace_id AND z.is_active = TRUE;

    RETURN jsonb_build_object(
        'ok', TRUE,
        'enabled', TRUE,
        'storeName', v_store.store_name,
        'storeSlug', v_store.store_slug,
        'currency', v_store.currency,
        'whatsappPhone', v_store.whatsapp_phone,
        'products', v_products,
        'deliveryZones', v_zones
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.worker_get_catalog_context TO anon, authenticated, service_role;

-- 3. Zero-Emoji Compliance for Merchant Order Notifications (/unslop)
CREATE OR REPLACE FUNCTION public.worker_prepare_order_notification(
    p_order_id UUID,
    p_worker_secret TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
    v_order RECORD;
    v_store RECORD;
    v_agent_id UUID;
    v_lines TEXT;
BEGIN
    IF NOT private.is_authorized_worker(p_worker_secret) THEN
        RAISE EXCEPTION 'Unauthorized worker access';
    END IF;

    SELECT o.*, s.workspace_id INTO v_order
    FROM public.store_orders o
    JOIN public.store_settings s ON s.id = o.store_id
    WHERE o.id = p_order_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', FALSE, 'error', 'Commande introuvable');
    END IF;

    SELECT store_name, notification_phone INTO v_store
    FROM public.store_settings
    WHERE id = v_order.store_id;

    IF v_store.notification_phone IS NULL OR v_store.notification_phone = '' THEN
        RETURN jsonb_build_object('ok', TRUE, 'send', FALSE, 'reason', 'Pas de numéro de notification configuré');
    END IF;

    SELECT id INTO v_agent_id
    FROM public.agents
    WHERE workspace_id = v_order.workspace_id AND status = 'active'
    ORDER BY created_at ASC
    LIMIT 1;

    IF NOT FOUND THEN
        SELECT a.id INTO v_agent_id
        FROM public.agents a
        JOIN public.whatsapp_connections c ON c.agent_id = a.id
        WHERE a.workspace_id = v_order.workspace_id AND c.status = 'connected'
        LIMIT 1;
    END IF;

    IF v_agent_id IS NULL THEN
        RETURN jsonb_build_object('ok', TRUE, 'send', FALSE, 'reason', 'Aucun agent WhatsApp actif pour expédier la notification');
    END IF;

    SELECT string_agg('- ' || quantity || 'x ' || title_snapshot || ' (' || (unit_price_xaf * quantity) || ' FCFA)', E'\n')
    INTO v_lines
    FROM public.store_order_items
    WHERE order_id = p_order_id;

    RETURN jsonb_build_object(
        'ok', TRUE,
        'send', TRUE,
        'agentId', v_agent_id,
        'toPhone', v_store.notification_phone,
        'text',
            'Nouvelle commande ' || v_order.order_number || ' — ' || v_store.store_name || E'\n\n' ||
            COALESCE(v_lines, '') || E'\n\n' ||
            'Sous-total : ' || v_order.subtotal_xaf || ' FCFA' || E'\n' ||
            'Livraison : ' || v_order.delivery_fee_xaf || ' FCFA' || E'\n' ||
            'Total : ' || v_order.total_amount_xaf || ' FCFA' || E'\n' ||
            'Paiement : ' || v_order.payment_method || ' (' || v_order.payment_status || ')' || E'\n\n' ||
            'Client : ' || v_order.customer_name || ' — ' || v_order.customer_phone ||
            CASE WHEN v_order.delivery_method = 'delivery'
                 THEN E'\nAdresse : ' || COALESCE(v_order.delivery_address, 'non précisée')
                 ELSE E'\nRetrait en boutique' END
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.worker_prepare_order_notification TO anon, authenticated, service_role;
