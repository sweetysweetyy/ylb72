import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const ToolInput = z.object({
  id: z.string().optional(),
  name: z.string().min(1).max(60).regex(/^[a-zA-Z0-9_\- ]+$/, "Lettres/chiffres/_-espace uniquement"),
  description: z.string().min(3).max(1000),
  tool_type: z.enum(["internal", "google", "webhook"]).default("webhook"),
  app: z.string().max(40).nullable().optional(),
  action_name: z.string().max(80).nullable().optional(),
  http_method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]).default("GET"),
  url: z.string().default(""),
  headers: z.record(z.string(), z.string()).default({}),
  body_template: z.string().nullable().optional(),
  enabled: z.boolean().default(true),
}).refine((t) => t.tool_type !== "webhook" || /^https?:\/\//.test(t.url), { message: "URL invalide", path: ["url"] });

/** Editing a native tool from the form only sends its internal://app/action URL: restore its type so it is not validated as a webhook. */
function withInternalUrl(i: unknown) {
  if (!i || typeof i !== "object") return i;
  const o = i as Record<string, unknown>;
  const m = typeof o.url === "string" ? /^internal:\/\/([^/]*)\/?(.*)$/.exec(o.url) : null;
  if (!m || (o.tool_type && o.tool_type !== "webhook")) return i;
  const [, app = "", action = ""] = m;
  return app === "google" || !app
    ? { ...o, tool_type: "google", app: null, action_name: null }
    : { ...o, tool_type: "internal", app, action_name: action || null };
}

export const listAgentTools = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("mm_agent_tools")
      .select("id, name, description, tool_type, app, action_name, http_method, url, headers, body_template, enabled, created_at, updated_at" as "*")
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const saveAgentTool = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => ToolInput.parse(withInternalUrl(i)))
  .handler(async ({ data, context }) => {
    const payload = {
      user_id: context.userId,
      name: data.name,
      description: data.description,
      tool_type: data.tool_type,
      app: data.app ?? null,
      action_name: data.action_name ?? null,
      http_method: data.tool_type === "webhook" ? data.http_method : "POST",
      url: data.tool_type === "webhook" ? data.url : `internal://${data.app ?? "google"}/${data.action_name ?? ""}`,
      headers: data.headers as never,
      body_template: data.body_template ?? null,
      enabled: data.enabled,
    };
    if (data.id) {
      const { error } = await context.supabase.from("mm_agent_tools").update(payload as never).eq("id", data.id).eq("user_id", context.userId);
      if (error) throw new Error(error.message);
      return { id: data.id };
    }
    const { data: row, error } = await context.supabase.from("mm_agent_tools").insert(payload as never).select("id").single();
    if (error || !row) throw new Error(error?.message ?? "Création échouée");
    return { id: row.id };
  });

export const toggleAgentTool = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => z.object({ id: z.string(), enabled: z.boolean() }).parse(i))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("mm_agent_tools").update({ enabled: data.enabled }).eq("id", data.id).eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const deleteAgentTool = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => z.object({ id: z.string() }).parse(i))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("mm_agent_tools").delete().eq("id", data.id).eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ---------- Journal des ticks cron ----------
export const getTickLogs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    // Tick logs are service-role only; read them server-side and keep only this user's results.
    const { data: autos } = await context.supabase
      .from("mm_automations").select("id, name").eq("user_id", context.userId);
    const mine = new Set((autos ?? []).map((a) => a.id));
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: raw, error } = await supabaseAdmin
      .from("mm_tick_logs")
      .select("id, ran_at, duration_ms, launched_count, results, error")
      .order("ran_at", { ascending: false })
      .limit(200);
    if (error) throw new Error("Impossible de charger le journal.");
    const ticks = (raw ?? []).map((t) => {
      const results = Array.isArray(t.results)
        ? (t.results as Array<{ automation_id?: string }>).filter((r) => r && mine.has(String(r.automation_id)))
        : [];
      return { ...t, results, error: null, launched_count: results.length };
    }).filter((t) => t.results.length > 0);
    return { ticks: ticks ?? [], autos: autos ?? [] };
  });

// ---------- Statut du fournisseur IA courant ----------
export const getAiProviderStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const hasGeminiPersonal = !!process.env.GEMINI_API_KEY?.trim();
    return {
      current_provider: hasGeminiPersonal ? ("gemini_personal" as const) : ("lovable_ai" as const),
      gemini_personal_enabled: hasGeminiPersonal,
    };
  });
