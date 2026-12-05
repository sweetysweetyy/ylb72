-- Réception Mailgun sans clé secrète côté Lovable : l'app appelle ces fonctions avec la clé publique
-- + un jeton secret stocké uniquement ici. Remplacez VOTRE_JETON_SECRET (long, aléatoire).
CREATE TABLE IF NOT EXISTS public.mg_inbound_secret (id int PRIMARY KEY DEFAULT 1 CHECK (id = 1), token text NOT NULL);
ALTER TABLE public.mg_inbound_secret ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mg_inbound_secret FROM anon, authenticated;
INSERT INTO public.mg_inbound_secret (id, token) VALUES (1, 'VOTRE_JETON_SECRET')
  ON CONFLICT (id) DO UPDATE SET token = EXCLUDED.token;

CREATE OR REPLACE FUNCTION public.mg_inbound_check(p_token text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_token IS NULL OR length(p_token) < 20 OR NOT EXISTS (SELECT 1 FROM mg_inbound_secret WHERE token = p_token) THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.mg_inbound_configs(p_token text, p_domains text[])
RETURNS TABLE (user_id uuid, domain text, signing_key text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM mg_inbound_check(p_token);
  RETURN QUERY SELECT c.user_id, lower(c.domain), c.signing_key FROM mailgun_connections c
    WHERE lower(c.domain) = ANY (p_domains) AND c.signing_key IS NOT NULL;
END $$;

CREATE OR REPLACE FUNCTION public.mg_inbound_mailboxes(p_token text, p_locals text[])
RETURNS TABLE (user_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM mg_inbound_check(p_token);
  RETURN QUERY SELECT DISTINCT b.user_id FROM sendy_mailboxes b WHERE b.local_part = ANY (p_locals);
END $$;

CREATE OR REPLACE FUNCTION public.mg_inbound_insert(p_token text, p_user_id uuid, p_msg jsonb)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid;
BEGIN
  PERFORM mg_inbound_check(p_token);
  INSERT INTO sendy_mail_messages (user_id, folder, from_address, from_name, to_addresses, cc_addresses,
    subject, body_text, body_html, raw_mime, provider_message_id, is_priority)
  VALUES (p_user_id, 'inbox', p_msg->>'from_address', p_msg->>'from_name', p_msg->>'to_addresses', p_msg->>'cc_addresses',
    p_msg->>'subject', p_msg->>'body_text', p_msg->>'body_html', p_msg->>'raw_mime', p_msg->>'provider_message_id',
    coalesce((p_msg->>'is_priority')::boolean, false))
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;

REVOKE ALL ON FUNCTION public.mg_inbound_check(text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mg_inbound_configs(text, text[]) TO anon;
GRANT EXECUTE ON FUNCTION public.mg_inbound_mailboxes(text, text[]) TO anon;
GRANT EXECUTE ON FUNCTION public.mg_inbound_insert(text, uuid, jsonb) TO anon;
