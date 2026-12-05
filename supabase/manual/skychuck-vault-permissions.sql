-- Run manually in the Supabase SQL editor after creating the chk_* Vault RPCs.
-- These functions decrypt arbitrary ciphertext: never expose them to browsers.
-- Does not change any AgentWebSky function, key or table.
BEGIN;
REVOKE ALL ON FUNCTION public.chk_encrypt_secret(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.chk_decrypt_secret(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.chk_encrypt_secret(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.chk_decrypt_secret(text) TO service_role;
COMMIT;

-- Expected: false / false / true for each function.
SELECT p.proname,
  has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute,
  has_function_privilege('service_role', p.oid, 'EXECUTE') AS server_execute
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN ('chk_encrypt_secret', 'chk_decrypt_secret');