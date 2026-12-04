-- SELLIFY PRO — Supabase Row Level Security (RLS) Policies
-- Enforces strict multi-tenant data isolation per user.

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_security_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pin_security ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activation_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sellify_pro_activations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activation_code_redemptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;

-- Profiles: users read/update only their own row
CREATE POLICY "profiles_own" ON public.profiles
  FOR ALL USING (id = auth.uid()) WITH CHECK (id = auth.uid());

-- Security settings: users can view own settings (PIN hash in pin_security has NO client policy!)
CREATE POLICY "security_settings_own" ON public.user_security_settings
  FOR SELECT USING (user_id = auth.uid());

-- pin_security: strictly server/Edge Function access via service_role only (zero client access)
-- activation_codes: strictly server/Edge Function access only

-- PRO activations: users can only read their own subscription status
CREATE POLICY "pro_activations_read_own" ON public.sellify_pro_activations
  FOR SELECT USING (user_id = auth.uid());

-- Stores: owner full access; public read only when published
CREATE POLICY "stores_owner_all" ON public.stores
  FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE POLICY "stores_public_published" ON public.stores
  FOR SELECT USING (is_published = TRUE);

CREATE POLICY "store_settings_owner_all" ON public.store_settings
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND s.user_id = auth.uid())
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND s.user_id = auth.uid())
  );

CREATE POLICY "store_settings_public_read" ON public.store_settings
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND s.is_published = TRUE)
  );

-- Products: owner full access; public read for published stores & available products
CREATE POLICY "products_owner_all" ON public.products
  FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE POLICY "products_public_read" ON public.products
  FOR SELECT USING (
    is_available = TRUE AND
    EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND s.is_published = TRUE)
  );

CREATE POLICY "product_images_owner" ON public.product_images
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_id AND p.user_id = auth.uid())
  );

CREATE POLICY "product_images_public_read" ON public.product_images
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.products p
      JOIN public.stores s ON s.id = p.store_id
      WHERE p.id = product_id AND p.is_available = TRUE AND s.is_published = TRUE
    )
  );

CREATE POLICY "product_variants_owner" ON public.product_variants
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_id AND p.user_id = auth.uid())
  );

CREATE POLICY "product_variants_public_read" ON public.product_variants
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.products p
      JOIN public.stores s ON s.id = p.store_id
      WHERE p.id = product_id AND p.is_available = TRUE AND s.is_published = TRUE
    )
  );

-- Customers & Orders: strictly private to store owner (public checkout runs via Edge Function)
CREATE POLICY "customers_owner_all" ON public.customers
  FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE POLICY "orders_owner_all" ON public.orders
  FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE POLICY "order_items_owner_all" ON public.order_items
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.user_id = auth.uid())
  );
