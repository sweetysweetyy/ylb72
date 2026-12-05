import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { aws } from "./db";

export const saveSite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        id: z.string().uuid().optional(),
        name: z.string().trim().min(1).max(100),
        url: z.string().trim().url().max(500),
        login_email: z.string().trim().max(255).optional().default(""),
        password: z.string().max(500).optional().default(""),
        notes: z.string().max(1000).optional().default(""),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = aws(context.supabase);
    const { encryptSecret } = await import("./crypto.server");
    const row: { name: string; url: string; login_email: string | null; notes: string | null; password_encrypted?: string } = {
      name: data.name,
      url: data.url,
      login_email: data.login_email || null,
      notes: data.notes || null,
    };
    if (data.password) row.password_encrypted = await encryptSecret(data.password);
    const q = data.id
      ? db.from("aws_sites").update(row).eq("id", data.id)
      : db.from("aws_sites").insert({ ...row, user_id: context.userId });
    const { error } = await q;
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const createTask = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ command: z.string().trim().min(3).max(2000), now: z.string().max(100), timezone: z.string().max(80).optional().default("") }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { createTaskCore } = await import("./agent-step.server");
    const task = await createTaskCore(context.supabase, context.userId, data);
    return { id: task.id, status: task.status };
  });

export const getSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = aws(context.supabase);
    const { normalizeModel } = await import("./agent.server");
    const { data } = await db.from("aws_agent_settings").select("*").eq("user_id", context.userId).maybeSingle();
    return {
      signup_email: data?.signup_email ?? "",
      has_signup_password: !!data?.signup_password_encrypted,
      google_email: data?.google_email ?? "",
      gmail_connected: !!data?.google_refresh_token_encrypted,
      model: normalizeModel(data?.model),
      profile: (data?.profile ?? {}) as Record<string, string>,
      card_last4: data?.card_last4 ?? "",
    };
  });

export const saveSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        signup_email: z.string().trim().max(255),
        signup_password: z.string().max(500).optional().default(""),
        model: z.enum(["openai/gpt-6-astra", "openai/gpt-6.1-sol", "openai/gpt-5.4-mini", "openai/gpt-6-luna"]).optional(),
        profile: z.record(z.string().regex(/^[A-Z0-9_]{1,40}$/), z.string().max(500)).optional(),
        card: z
          .object({
            number: z.string().regex(/^[0-9 ]{12,23}$/),
            exp_month: z.string().regex(/^\d{2}$/),
            exp_year: z.string().regex(/^\d{2,4}$/),
            cvv: z.string().regex(/^\d{3,4}$/),
            holder: z.string().trim().max(100),
          })
          .optional(),
        clear_card: z.boolean().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = aws(context.supabase);
    const { encryptSecret } = await import("./crypto.server");
    const row: Record<string, unknown> = { user_id: context.userId, signup_email: data.signup_email || null, updated_at: new Date().toISOString() };
    if (data.model) row["model"] = data.model;
    if (data.signup_password) row["signup_password_encrypted"] = await encryptSecret(data.signup_password);
    if (data.profile) row["profile"] = Object.fromEntries(Object.entries(data.profile).filter(([, v]) => v.trim()));
    if (data.card) {
      const number = data.card.number.replace(/\s/g, "");
      row["card_encrypted"] = await encryptSecret(JSON.stringify({ ...data.card, number }));
      row["card_last4"] = number.slice(-4);
    } else if (data.clear_card) {
      row["card_encrypted"] = null;
      row["card_last4"] = null;
    }
    const { error } = await db.from("aws_agent_settings").upsert(row);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const googleAuthUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ origin: z.string().url().max(200) }).parse(d))
  .handler(async ({ data, context }) => {
    const origin = new URL(data.origin).origin;
    if (!origin.startsWith("https://") && !origin.startsWith("http://localhost")) throw new Error("Origine invalide");
    const { makeState, authUrl } = await import("./gmail.server");
    return { url: await authUrl(context.userId, origin, await makeState(context.userId, origin)) };
  });

export const disconnectGmail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = aws(context.supabase);
    await db.from("aws_agent_settings").update({ google_refresh_token_encrypted: null, google_email: null }).eq("user_id", context.userId);
    return { ok: true };
  });

export const agentStep = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ taskId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { runAgentStep } = await import("./agent-step.server");
    return runAgentStep(context.supabase, data.taskId);
  });

export const cancelTask = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ taskId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const db = aws(context.supabase);
    await db.from("aws_tasks").update({ status: "failed", result: "Annulé par l'utilisateur.", session_endpoint: null }).eq("id", data.taskId);
    return { ok: true };
  });

export const transcribe = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => {
    if (!(d instanceof FormData)) throw new Error("FormData attendu");
    const f = d.get("audio");
    if (!(f instanceof Blob)) throw new Error("Audio manquant");
    if (f.size > 20_000_000) throw new Error("Audio trop long");
    return f;
  })
  .handler(async ({ data }) => {
    const { transcribeAudio } = await import("@lovable.dev/ai-gateway");
    const file = new File([data], "voice.webm", { type: data.type || "audio/webm" });
    const res = await transcribeAudio({ model: "openai/gpt-transcribe" as "google/gemini-3.5-transcribe", file, language: "fr" });
    const text = typeof res === "string" ? res : (res as { text?: string }).text ?? "";
    return { text };
  });