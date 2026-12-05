import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const AppInput = z.object({
  app_name: z.string().min(1).max(100),
  base_url: z.string().url(),
  api_key: z.string().min(1),
  description: z.string().max(500).optional().nullable(),
  auth_scheme: z.enum(["bearer", "apikey", "basic", "none"]).default("bearer"),
  openapi_url: z.string().url().optional().nullable(),
});

export const listApps = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("chk_connected_apps")
      .select("id, app_name, base_url, description, auth_scheme, openapi_url, status, last_connection_at, created_at, updated_at")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const createApp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => AppInput.parse(d))
  .handler(async ({ data, context }) => {
    const { encryptSecret } = await import("@/skychuck/lib/crypto.server");
    const { data: row, error } = await context.supabase
      .from("chk_connected_apps")
      .insert({
        user_id: context.userId,
        app_name: data.app_name,
        base_url: data.base_url,
        api_key_encrypted: await encryptSecret(data.api_key),
        description: data.description ?? null,
        auth_scheme: data.auth_scheme,
        openapi_url: data.openapi_url ?? null,
        status: "active",
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { id: row.id };
  });

const UpdateInput = z.object({
  id: z.string().uuid(),
  app_name: z.string().min(1).max(100).optional(),
  base_url: z.string().url().optional(),
  api_key: z.string().min(1).optional(),
  description: z.string().max(500).optional().nullable(),
  auth_scheme: z.enum(["bearer", "apikey", "basic", "none"]).optional(),
  openapi_url: z.string().url().optional().nullable(),
  status: z.enum(["active", "inactive"]).optional(),
});

export const updateApp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => UpdateInput.parse(d))
  .handler(async ({ data, context }) => {
    const patch: {
      app_name?: string; base_url?: string; description?: string | null;
      auth_scheme?: string; openapi_url?: string | null; status?: string;
      api_key_encrypted?: string;
    } = {};
    if (data.app_name !== undefined) patch.app_name = data.app_name;
    if (data.base_url !== undefined) patch.base_url = data.base_url;
    if (data.description !== undefined) patch.description = data.description;
    if (data.auth_scheme !== undefined) patch.auth_scheme = data.auth_scheme;
    if (data.openapi_url !== undefined) patch.openapi_url = data.openapi_url;
    if (data.status !== undefined) patch.status = data.status;
    if (data.api_key) {
      const { encryptSecret } = await import("@/skychuck/lib/crypto.server");
      patch.api_key_encrypted = await encryptSecret(data.api_key);
    }
    const { error } = await context.supabase
      .from("chk_connected_apps")
      .update(patch)
      .eq("id", data.id)
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const deleteApp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("chk_connected_apps")
      .delete()
      .eq("id", data.id)
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

const TestInput = z.object({
  base_url: z.string().url(),
  api_key: z.string().min(1),
  auth_scheme: z.enum(["bearer", "apikey", "basic", "none"]).default("bearer"),
  endpoint: z.string().default("/"),
});

export const testConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => TestInput.parse(d))
  .handler(async ({ data }) => {
    const { callApi } = await import("@/skychuck/lib/http-service.server");
    const res = await callApi({
      baseUrl: data.base_url,
      apiKey: data.api_key,
      authScheme: data.auth_scheme,
      method: "GET",
      endpoint: data.endpoint,
      retries: 0,
      timeoutMs: 10000,
    });
    return {
      ok: res.ok || res.status > 0, // any HTTP reply means reachable
      status: res.status,
      durationMs: res.durationMs,
      error: res.error,
    };
  });

const CallInput = z.object({
  app_id: z.string().uuid(),
  method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]),
  endpoint: z.string().min(1),
  body: z.unknown().optional(),
  query: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
});

export const executeApiCall = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => CallInput.parse(d))
  .handler(async ({ data, context }) => {
    const { data: app, error } = await context.supabase
      .from("chk_connected_apps")
      .select("id, app_name, base_url, api_key_encrypted, auth_scheme, status")
      .eq("id", data.app_id)
      .eq("user_id", context.userId)
      .single();
    if (error || !app) throw new Error("Application introuvable");
    if (app.status !== "active") throw new Error("Application désactivée");

    const { decryptSecret } = await import("@/skychuck/lib/crypto.server");
    const { callApi } = await import("@/skychuck/lib/http-service.server");
    const apiKey = await decryptSecret(app.api_key_encrypted);
    const res = await callApi({
      baseUrl: app.base_url,
      apiKey,
      authScheme: (app.auth_scheme as "bearer" | "apikey" | "basic" | "none") ?? "bearer",
      method: data.method,
      endpoint: data.endpoint,
      body: data.body,
      query: data.query,
    });

    await context.supabase.from("chk_api_call_logs").insert({
      user_id: context.userId,
      app_id: app.id,
      app_name: app.app_name,
      endpoint: data.endpoint,
      method: data.method,
      status_code: res.status,
      duration_ms: res.durationMs,
      success: res.ok,
      error_message: res.error ?? null,
    });

    if (res.ok) {
      await context.supabase
        .from("chk_connected_apps")
        .update({ last_connection_at: new Date().toISOString() })
        .eq("id", app.id);
    }

    return {
      ok: res.ok,
      status: res.status,
      durationMs: res.durationMs,
      data: JSON.stringify(res.data ?? null),
      error: res.error,
    };
  });

export const listLogs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("chk_api_call_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) throw new Error(error.message);
    return data ?? [];
  });
