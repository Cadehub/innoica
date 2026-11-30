-- ====================================================================
-- INNOICA WhatsApp Agent Studio — Migration
-- 20261128000023_store_enhancements_order_modes_and_escalation.sql
-- Store Order Modes, Staff Notifications, Compact Hero, and Escalation
-- ====================================================================

-- 1. Ensure order mode, notification phone, and required fields on store_settings
ALTER TABLE public.store_settings
    ADD COLUMN IF NOT EXISTS order_mode TEXT NOT NULL DEFAULT 'whatsapp_direct',
    ADD COLUMN IF NOT EXISTS order_notification_phone TEXT,
    ADD COLUMN IF NOT EXISTS order_notification_email TEXT,
    ADD COLUMN IF NOT EXISTS order_fields JSONB NOT NULL DEFAULT '["name", "phone", "city_address", "notes"]'::jsonb,
    ADD COLUMN IF NOT EXISTS order_escalation_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS compact_hero BOOLEAN NOT NULL DEFAULT TRUE;

-- 2. Ensure indexes on store_settings and products
CREATE INDEX IF NOT EXISTS idx_store_settings_order_mode ON public.store_settings (order_mode);
CREATE INDEX IF NOT EXISTS idx_products_workspace_stock ON public.products (workspace_id, is_active, stock_quantity);
CREATE INDEX IF NOT EXISTS idx_store_orders_customer_phone ON public.store_orders (customer_phone);

-- 3. Function to record an order created via WhatsApp conversation
CREATE OR REPLACE FUNCTION public.create_store_order_from_whatsapp(
    p_workspace_id UUID,
    p_customer_name TEXT,
    p_customer_phone TEXT,
    p_delivery_address TEXT,
    p_items JSONB,
    p_total_amount_xaf INT,
    p_notes TEXT DEFAULT NULL,
    p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
    v_order_num TEXT;
    v_order_id UUID;
    v_item JSONB;
BEGIN
    -- Generate order number: CMD-YYYYMMDD-XXXX
    v_order_num := 'CMD-' || to_char(NOW(), 'YYYYMMDD') || '-' || upper(substring(gen_random_uuid()::text, 1, 4));

    INSERT INTO public.store_orders (
        workspace_id,
        order_number,
        customer_name,
        customer_phone,
        delivery_address,
        delivery_method,
        subtotal_xaf,
        total_amount_xaf,
        payment_method,
        payment_status,
        order_status,
        notes,
        metadata
    ) VALUES (
        p_workspace_id,
        v_order_num,
        COALESCE(NULLIF(TRIM(p_customer_name), ''), 'Client WhatsApp'),
        p_customer_phone,
        p_delivery_address,
        'delivery',
        p_total_amount_xaf,
        p_total_amount_xaf,
        'cash_on_delivery',
        'pending_verification',
        'pending',
        p_notes,
        p_metadata
    )
    RETURNING id INTO v_order_id;

    -- Insert line items if array provided
    IF jsonb_typeof(p_items) = 'array' THEN
        FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
            INSERT INTO public.store_order_items (
                order_id,
                product_id,
                product_title,
                quantity,
                unit_price_xaf,
                total_price_xaf
            ) VALUES (
                v_order_id,
                CASE WHEN (v_item->>'product_id') IS NOT NULL AND (v_item->>'product_id') ~* '^[0-9a-f-]{36}$'
                     THEN (v_item->>'product_id')::uuid ELSE NULL END,
                COALESCE(v_item->>'title', 'Article'),
                COALESCE((v_item->>'quantity')::int, 1),
                COALESCE((v_item->>'unit_price_xaf')::int, 0),
                COALESCE((v_item->>'total_price_xaf')::int, COALESCE((v_item->>'unit_price_xaf')::int, 0) * COALESCE((v_item->>'quantity')::int, 1))
            );
        END LOOP;
    END IF;

    RETURN jsonb_build_object(
        'success', TRUE,
        'order_id', v_order_id,
        'order_number', v_order_num,
        'total_amount_xaf', p_total_amount_xaf
    );
END;
$$;
