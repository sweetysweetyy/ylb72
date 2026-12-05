GRANT SELECT, INSERT, UPDATE, DELETE ON public.biz_links TO authenticated;
GRANT ALL ON public.biz_links TO service_role;
DROP POLICY IF EXISTS biz_links_owner_insert ON public.biz_links;
CREATE POLICY biz_links_owner_insert ON public.biz_links FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid() AND EXISTS (SELECT 1 FROM public.biz_contacts c WHERE c.id = contact_id AND c.user_id = auth.uid()));
DROP POLICY IF EXISTS biz_links_owner_update ON public.biz_links;
CREATE POLICY biz_links_owner_update ON public.biz_links FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid() AND EXISTS (SELECT 1 FROM public.biz_contacts c WHERE c.id = contact_id AND c.user_id = auth.uid()));