import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export const getSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase
      .from("chk_user_settings")
      .select("ai_model, system_prompt")
      .eq("user_id", context.userId)
      .maybeSingle();
    return data ?? { ai_model: "google/gemini-3.6-flash", system_prompt: null };
  });

const SettingsInput = z.object({
  ai_model: z.string().min(1).max(100),
  system_prompt: z.string().max(4000).optional().nullable(),
});

export const updateSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => SettingsInput.parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("chk_user_settings")
      .upsert({
        user_id: context.userId,
        ai_model: data.ai_model,
        system_prompt: data.system_prompt ?? null,
      });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const getProfile = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase
      .from("profiles")
      .select("id, email, display_name, avatar_url")
      .eq("id", context.userId)
      .maybeSingle();
    return data;
  });
