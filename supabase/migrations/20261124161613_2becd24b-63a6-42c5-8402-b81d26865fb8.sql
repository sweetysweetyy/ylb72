CREATE TABLE public.user_google_credentials (
  user_id uuid PRIMARY KEY,
  client_id text NOT NULL,
  client_secret text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT (user_id, client_id, created_at, updated_at), INSERT, UPDATE, DELETE ON public.user_google_credentials TO authenticated;
GRANT ALL ON public.user_google_credentials TO service_role;
ALTER TABLE public.user_google_credentials ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own google credentials" ON public.user_google_credentials FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE TRIGGER user_google_credentials_updated BEFORE UPDATE ON public.user_google_credentials FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();