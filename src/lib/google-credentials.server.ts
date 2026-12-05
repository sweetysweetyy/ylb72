// Per-user Google OAuth client credentials (each user brings their own Google Cloud client).
export async function getUserGoogleCreds(userId: string): Promise<{ clientId: string; clientSecret: string }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data } = await (supabaseAdmin as any)
    .from("user_google_credentials")
    .select("client_id, client_secret")
    .eq("user_id", userId)
    .maybeSingle();
  if (!data?.client_id || !data?.client_secret) {
    throw new Error("Identifiants Google manquants : ajoutez votre Client ID et Client Secret dans Paramètres → Connexion Google.");
  }
  return { clientId: data.client_id as string, clientSecret: data.client_secret as string };
}
