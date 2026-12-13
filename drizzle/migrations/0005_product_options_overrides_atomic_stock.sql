ALTER TABLE public.custom_products ADD COLUMN IF NOT EXISTS shape_options text[] NOT NULL DEFAULT '{}';

CREATE TABLE public.product_catalog_overrides (
  product_ref text PRIMARY KEY,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  price_pkr integer NOT NULL CHECK (price_pkr BETWEEN 100 AND 100000),
  sizes text[] NOT NULL DEFAULT '{}',
  shapes text[] NOT NULL DEFAULT '{}',
  image_urls text[] NOT NULL DEFAULT '{}',
  is_active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.product_catalog_overrides TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.product_catalog_overrides TO authenticated;
GRANT ALL ON public.product_catalog_overrides TO service_role;
ALTER TABLE public.product_catalog_overrides ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Active catalog overrides are public" ON public.product_catalog_overrides FOR SELECT TO anon USING (is_active);
CREATE POLICY "Active catalog overrides and admin previews are readable" ON public.product_catalog_overrides FOR SELECT TO authenticated USING (is_active OR public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins add catalog overrides" ON public.product_catalog_overrides FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins edit catalog overrides" ON public.product_catalog_overrides FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins remove catalog overrides" ON public.product_catalog_overrides FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));

CREATE OR REPLACE FUNCTION public.save_shop_order_with_stock(p_order jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order_id uuid := (p_order->>'id')::uuid;
  v_user_id uuid := (p_order->>'user_id')::uuid;
  v_existing public.shop_orders;
  v_item record;
  v_stock integer;
BEGIN
  IF v_order_id IS NULL OR v_user_id IS NULL OR jsonb_typeof(p_order->'items') <> 'array' THEN
    RAISE EXCEPTION 'Invalid order details';
  END IF;

  SELECT * INTO v_existing FROM public.shop_orders WHERE id = v_order_id;
  IF FOUND THEN
    IF v_existing.user_id <> v_user_id THEN RAISE EXCEPTION 'Invalid order'; END IF;
    RETURN jsonb_build_object('id', v_existing.id, 'total_pkr', v_existing.total_pkr, 'already_submitted', true);
  END IF;

  FOR v_item IN
    SELECT item->>'product_id' AS product_id, SUM((item->>'quantity')::integer)::integer AS quantity
    FROM jsonb_array_elements(p_order->'items') AS item
    GROUP BY item->>'product_id'
    ORDER BY item->>'product_id'
  LOOP
    SELECT stock INTO v_stock
    FROM public.product_inventory
    WHERE product_ref = v_item.product_id
    FOR UPDATE;
    IF FOUND AND v_stock IS NOT NULL AND v_stock < v_item.quantity THEN
      RAISE EXCEPTION 'Product % is out of stock', v_item.product_id;
    END IF;
  END LOOP;

  INSERT INTO public.shop_orders (
    id, user_id, email, full_name, street, area, city, postal_code, phone, items,
    subtotal_pkr, discount_pkr, delivery_pkr, total_pkr, voucher_code,
    payment_method, sender_name, sender_account, transaction_id, payment_status
  ) VALUES (
    v_order_id, v_user_id, p_order->>'email', p_order->>'full_name', p_order->>'street',
    p_order->>'area', p_order->>'city', p_order->>'postal_code', p_order->>'phone', p_order->'items',
    (p_order->>'subtotal_pkr')::integer, (p_order->>'discount_pkr')::integer,
    (p_order->>'delivery_pkr')::integer, (p_order->>'total_pkr')::integer, p_order->>'voucher_code',
    p_order->>'payment_method', p_order->>'sender_name', p_order->>'sender_account',
    p_order->>'transaction_id', p_order->>'payment_status'
  );

  FOR v_item IN
    SELECT item->>'product_id' AS product_id, SUM((item->>'quantity')::integer)::integer AS quantity
    FROM jsonb_array_elements(p_order->'items') AS item
    GROUP BY item->>'product_id'
    ORDER BY item->>'product_id'
  LOOP
    UPDATE public.product_inventory
    SET stock = stock - v_item.quantity, updated_at = now()
    WHERE product_ref = v_item.product_id AND stock IS NOT NULL;
  END LOOP;

  RETURN jsonb_build_object('id', v_order_id, 'total_pkr', (p_order->>'total_pkr')::integer, 'already_submitted', false);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.save_shop_order_with_stock(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_shop_order_with_stock(jsonb) TO service_role;