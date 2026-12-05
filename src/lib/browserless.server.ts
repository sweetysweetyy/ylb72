/* eslint-disable @typescript-eslint/no-explicit-any */
import type { SupabaseClient } from "@supabase/supabase-js";

export const DEFAULT_BROWSERLESS_ENDPOINT = "https://production-sfo.browserless.io/chromium/bql";

export type UserBrowserlessConfig = {
  apiKey: string;
  endpoint: string;
};

export function normalizeBrowserlessEndpoint(endpoint?: string | null): string {
  const trimmed = (endpoint ?? "").trim();
  if (!trimmed) return DEFAULT_BROWSERLESS_ENDPOINT;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("URL d'endpoint Browserless invalide.");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("L'endpoint Browserless doit commencer par https:// ou http://.");
  }
  parsed.searchParams.delete("token");
  return parsed.toString();
}

export async function getUserBrowserlessConfig(
  sb: SupabaseClient<any>,
  userId: string,
): Promise<UserBrowserlessConfig> {
  const { data, error } = await (sb as any)
    .from("browserless_connections")
    .select("api_key, endpoint")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    throw new Error(`Impossible de lire la connexion Browserless : ${error.message}`);
  }
  const apiKey = typeof data?.api_key === "string" ? data.api_key.trim() : "";
  if (!apiKey) {
    throw new Error(
      "Connexion Browserless requise. Configurez votre token Browserless dans les paramètres du Laboratoire (/settings?tab=browserless).",
    );
  }
  return {
    apiKey,
    endpoint: normalizeBrowserlessEndpoint(data?.endpoint),
  };
}

export async function testBrowserlessConnection(apiKey: string, endpoint: string): Promise<void> {
  const cleanKey = apiKey.trim();
  if (!cleanKey) throw new Error("Le token API Browserless est requis.");
  const target = new URL(normalizeBrowserlessEndpoint(endpoint));
  target.searchParams.set("token", cleanKey);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(target.toString(), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query: "query { __typename }" }),
      signal: controller.signal,
    });
    const body = await res.text();
    if (res.status === 401 || res.status === 403) {
      throw new Error("Token Browserless invalide ou non autorisé.");
    }
    if (!res.ok) {
      throw new Error(`Erreur Browserless [${res.status}] : ${body.slice(0, 200)}`);
    }
    let json: { data?: Record<string, unknown>; errors?: Array<{ message?: string }> };
    try {
      json = JSON.parse(body);
    } catch {
      throw new Error("Réponse inattendue de l'endpoint Browserless (JSON invalide).");
    }
    if (json.errors?.length) {
      throw new Error(`Browserless : ${json.errors.map((e) => e.message ?? "erreur").join("; ")}`);
    }
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error("Délai d'attente dépassé lors du test de connexion Browserless.");
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}