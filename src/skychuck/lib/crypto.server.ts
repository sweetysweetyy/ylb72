// Called only from authenticated handlers. Supabase Vault owns the dedicated
// SKY Chuck key; privileged RPCs must be executable by service_role only.
export async function encryptSecret(plaintext: string): Promise<string> {
  if (!plaintext) throw new Error("La clé API est vide.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.rpc("chk_encrypt_secret", { p_plain: plaintext });
  if (error || typeof data !== "string" || !data.startsWith("-----BEGIN PGP MESSAGE-----")) {
    throw new Error("Impossible de chiffrer la clé API avec Supabase Vault. Vérifiez la configuration SKY Chuck dans Supabase.");
  }
  return data;
}

export async function decryptSecret(stored: string): Promise<string> {
  if (!stored.startsWith("-----BEGIN PGP MESSAGE-----")) {
    throw new Error("Ancien format de clé API : renseignez à nouveau la clé dans les applications SKY Chuck.");
  }
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.rpc("chk_decrypt_secret", { p_cipher: stored });
  if (error || typeof data !== "string" || !data) {
    throw new Error("Impossible de déchiffrer la clé API. Vérifiez Supabase Vault ou renseignez à nouveau la clé dans SKY Chuck.");
  }
  return data;
}

export function maskKey(k: string): string {
  if (!k) return "";
  if (k.length <= 8) return "•".repeat(k.length);
  return k.slice(0, 4) + "•".repeat(Math.min(k.length - 8, 12)) + k.slice(-4);
}
