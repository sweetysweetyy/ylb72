/* eslint-disable @typescript-eslint/no-explicit-any */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  DEFAULT_BROWSERLESS_ENDPOINT,
  normalizeBrowserlessEndpoint,
  testBrowserlessConnection,
} from "@/lib/browserless.server";

export const getBrowserlessConnection = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await (context.supabase as any)
      .from("browserless_connections")
      .select("endpoint, status, status_message, last_tested_at, api_key")
      .eq("user_id", context.userId)
      .maybeSingle();

    return {
      connected: Boolean(data?.api_key),
      hasApiKey: Boolean(data?.api_key),
      endpoint: data?.endpoint ?? DEFAULT_BROWSERLESS_ENDPOINT,
      status: data?.status ?? "disconnected",
      statusMessage: data?.status_message ?? null,
      lastTestedAt: data?.last_tested_at ?? null,
    };
  });

const SaveBrowserlessSchema = z.object({
  apiKey: z.string().trim().max(500).optional().default(""),
  endpoint: z.string().trim().max(500).optional().default(DEFAULT_BROWSERLESS_ENDPOINT),
});

export const saveBrowserlessConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => SaveBrowserlessSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { data: existing } = await (context.supabase as any)
      .from("browserless_connections")
      .select("api_key")
      .eq("user_id", context.userId)
      .maybeSingle();

    const apiKey = data.apiKey || existing?.api_key || "";
    if (!apiKey) throw new Error("Le token API Browserless est requis.");

    const endpoint = normalizeBrowserlessEndpoint(data.endpoint);
    await testBrowserlessConnection(apiKey, endpoint);

    const { error } = await (context.supabase as any)
      .from("browserless_connections")
      .upsert(
        {
          user_id: context.userId,
          api_key: apiKey,
          endpoint,
          status: "connected",
          status_message: null,
          last_tested_at: new Date().toISOString(),
        },
        { onConflict: "user_id" },
      );

    if (error) throw new Error(error.message);
    return { ok: true, endpoint };
  });

export const deleteBrowserlessConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { error } = await (context.supabase as any)
      .from("browserless_connections")
      .delete()
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });