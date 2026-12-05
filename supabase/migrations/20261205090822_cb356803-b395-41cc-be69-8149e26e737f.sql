CREATE TABLE public.lab_tool_executions (
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 operation text NOT NULL,
 fingerprint text NOT NULL,
 token uuid NOT NULL DEFAULT gen_random_uuid(),
 status text NOT NULL CHECK (status IN ('running','succeeded','unknown')),
 result jsonb,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id, operation, fingerprint)
);
GRANT ALL ON public.lab_tool_executions TO service_role;
REVOKE ALL ON public.lab_tool_executions FROM anon, authenticated;
ALTER TABLE public.lab_tool_executions ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION public.lab_claim_tool_execution(p_user_id uuid, p_operation text, p_fingerprint text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.lab_tool_executions%ROWTYPE; t uuid := gen_random_uuid();
BEGIN
 IF p_user_id IS NULL OR length(p_operation) NOT BETWEEN 1 AND 200 OR p_fingerprint !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'Invalid tool execution'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_user_id::text || ':' || p_operation || ':' || p_fingerprint, 0));
 SELECT * INTO r FROM public.lab_tool_executions WHERE user_id = p_user_id AND operation = p_operation AND fingerprint = p_fingerprint FOR UPDATE;
 IF FOUND THEN
   IF r.status = 'succeeded' AND r.updated_at > now() - interval '5 minutes' THEN
     RETURN jsonb_build_object('state','replay','result',r.result);
   END IF;
   IF r.status <> 'succeeded' THEN
     RETURN jsonb_build_object('state','blocked');
   END IF;
   UPDATE public.lab_tool_executions SET token=t,status='running',result=NULL,created_at=now(),updated_at=now() WHERE user_id=p_user_id AND operation=p_operation AND fingerprint=p_fingerprint;
 ELSE
   INSERT INTO public.lab_tool_executions(user_id,operation,fingerprint,token,status) VALUES(p_user_id,p_operation,p_fingerprint,t,'running');
 END IF;
 RETURN jsonb_build_object('state','execute','token',t);
END $$;
REVOKE ALL ON FUNCTION public.lab_claim_tool_execution(uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.lab_claim_tool_execution(uuid,text,text) TO service_role;
CREATE OR REPLACE FUNCTION public.lab_finish_tool_execution(p_user_id uuid, p_operation text, p_fingerprint text, p_token uuid, p_status text, p_result jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
 IF p_status NOT IN ('succeeded','unknown') THEN RAISE EXCEPTION 'Invalid outcome'; END IF;
 UPDATE public.lab_tool_executions SET status=p_status,result=p_result,updated_at=now() WHERE user_id=p_user_id AND operation=p_operation AND fingerprint=p_fingerprint AND token=p_token AND status='running';
 GET DIAGNOSTICS n = ROW_COUNT;
 RETURN n = 1;
END $$;
REVOKE ALL ON FUNCTION public.lab_finish_tool_execution(uuid,text,text,uuid,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.lab_finish_tool_execution(uuid,text,text,uuid,text,jsonb) TO service_role;