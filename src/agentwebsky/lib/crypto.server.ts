/* eslint-disable @typescript-eslint/no-explicit-any */
// Native encryption via Supabase Vault + pgcrypto RPCs (no key stored in Lovable).
export async function encryptSecret(plain: string): Promise<string> {
  if (!plain) return "";
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await (supabaseAdmin as any).rpc("aws_encrypt_secret", { p_plain: plain });
  if (error || typeof data !== "string") {
    throw new Error(error?.message || "Erreur lors du chiffrement via Supabase Vault");
  }
  return data;
}

export async function decryptSecret(enc: string): Promise<string> {
  if (!enc) return "";
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await (supabaseAdmin as any).rpc("aws_decrypt_secret", { p_cipher: enc });
  if (error) {
    throw new Error(error.message || "Erreur lors du déchiffrement via Supabase Vault");
  }
  return typeof data === "string" ? data : "";
}