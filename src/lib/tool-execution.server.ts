import { z } from "zod";

// Five minutes is a replay window, not a lease: uncertain/running writes never expire automatically.
export const TOOL_REPLAY_WINDOW_MS = 5 * 60_000;
const claimSchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal("execute"), token: z.string().uuid() }),
  z.object({ state: z.literal("replay"), result: z.unknown() }),
  z.object({ state: z.literal("blocked") }),
]);

export function canonicalInput(value: unknown): string {
  if (value === undefined) return "null";
  if (Array.isArray(value)) return `[${value.map(canonicalInput).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value).filter(([, v]) => v !== undefined).sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonicalInput(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

export async function toolFingerprint(input: unknown): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonicalInput(input)));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function readOnlyTool(name: string): boolean {
  const action = name.split("__").at(-1) ?? name;
  return /^(lire_|lister_|consulter_|chercher_|ouvrir_|list_|read_|get_|search_)/.test(action)
    || action === "nouveaux_fichiers" || action === "detail_reunion";
}

export interface ExecutionStore {
  claim: (userId: string, operation: string, fingerprint: string) => Promise<unknown>;
  finish: (userId: string, operation: string, fingerprint: string, token: string, status: "succeeded" | "unknown", result: unknown) => Promise<void>;
}

async function serverStore(): Promise<ExecutionStore> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return {
    async claim(userId, operation, fingerprint) {
      const { data, error } = await supabaseAdmin.rpc("lab_claim_tool_execution", {
        p_user_id: userId, p_operation: operation, p_fingerprint: fingerprint,
      });
      if (error) throw new Error("Protection anti-doublon indisponible : aucune écriture n’a été lancée.");
      return data;
    },
    async finish(userId, operation, fingerprint, token, status, result) {
      const { data, error } = await supabaseAdmin.rpc("lab_finish_tool_execution", {
        p_user_id: userId, p_operation: operation, p_fingerprint: fingerprint, p_token: token,
        p_status: status, p_result: JSON.parse(JSON.stringify(result ?? null)),
      });
      if (error || data !== true) throw new Error("Résultat non confirmé : vérifiez l’action avant de la redemander.");
    },
  };
}

/** Caller must already have verified the owner. Never expose these service-role RPCs to browsers. */
export async function executeToolOnce<T>(userId: string, operation: string, input: unknown, run: () => Promise<T>, store?: ExecutionStore): Promise<T> {
  z.string().uuid().parse(userId);
  const fingerprint = await toolFingerprint(input);
  const journal = store ?? await serverStore();
  const claim = claimSchema.parse(await journal.claim(userId, operation, fingerprint));
  if (claim.state === "blocked") throw new Error("Action déjà en cours ou résultat incertain : vérifiez son état avant toute nouvelle tentative.");
  if (claim.state === "replay") return claim.result as T;
  try {
    const result = await run();
    const failed = result && typeof result === "object" && (("error" in result && Boolean(result.error)) || ("ok" in result && result.ok === false));
    await journal.finish(userId, operation, fingerprint, claim.token, failed ? "unknown" : "succeeded", result);
    return result;
  } catch (error) {
    // The external effect might already exist. Retain the claim even if recording also fails.
    try { await journal.finish(userId, operation, fingerprint, claim.token, "unknown", null); } catch { /* retain running evidence */ }
    throw error;
  }
}