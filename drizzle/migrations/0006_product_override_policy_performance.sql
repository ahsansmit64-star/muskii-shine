DROP POLICY "Active catalog overrides and admin previews are readable" ON public.product_catalog_overrides;
DROP POLICY "Admins add catalog overrides" ON public.product_catalog_overrides;
DROP POLICY "Admins edit catalog overrides" ON public.product_catalog_overrides;
DROP POLICY "Admins remove catalog overrides" ON public.product_catalog_overrides;
CREATE POLICY "Active catalog overrides and admin previews are readable" ON public.product_catalog_overrides FOR SELECT TO authenticated USING (is_active OR (select public.has_role((select auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Admins add catalog overrides" ON public.product_catalog_overrides FOR INSERT TO authenticated WITH CHECK ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Admins edit catalog overrides" ON public.product_catalog_overrides FOR UPDATE TO authenticated USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role))) WITH CHECK ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Admins remove catalog overrides" ON public.product_catalog_overrides FOR DELETE TO authenticated USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));