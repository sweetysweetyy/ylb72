// Core agent step & task planner, shared by server functions, background cron, Smart Teams and MyMackenzy.
// `sb` is either the user's RLS client or a scoped/admin client.
import type { SupabaseClient } from "@supabase/supabase-js";
import { aws } from "./db";
import type { AwsSiteRow, AwsStep } from "@/agentwebsky/types";

const MAX_STEPS = 120;

export async function createTaskCore(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  sb: SupabaseClient<any>,
  userId: string,
  input: { command: string; now?: string; timezone?: string },
): Promise<{ id: string; status: string; goal: string | null; result: string | null }> {
  const db = aws(sb);
  const { planTask, normalizeModel } = await import("./agent.server");
  const { resolveAppAiModel } = await import("@/lib/ai-models.server");
  const { data: sites } = await db.from("aws_sites").select("id,name,url").eq("user_id", userId);
  const { data: settings } = await db.from("aws_agent_settings").select("model").eq("user_id", userId).maybeSingle();
  const model = await resolveAppAiModel(sb, userId, "agentwebsky", normalizeModel(settings?.model));
  const tz = input.timezone || "Europe/Paris";
  const nowStr = input.now || `${new Date().toLocaleString("fr-FR", { dateStyle: "full", timeStyle: "short", timeZone: tz })} (${tz})`;
  const plan = await planTask(input.command, sites ?? [], nowStr, model);
  const site = (sites ?? []).find((s) => s.id === plan.site_id);
  let startUrl: string | null = null;
  if (!site && typeof plan.start_url === "string") {
    try {
      const u = new URL(plan.start_url);
      if (u.protocol === "https:" || u.protocol === "http:") startUrl = u.toString();
    } catch { /* invalid */ }
  }
  const ok = !!site || !!startUrl;
  const { data: task, error } = await db
    .from("aws_tasks")
    .insert({
      user_id: userId,
      command: input.command,
      goal: plan.goal ?? input.command,
      site_id: site?.id ?? null,
      start_url: startUrl,
      timezone: tz,
      status: ok ? "running" : "failed",
      result: ok ? null : plan.error ?? "Impossible de déterminer quel site visiter.",
    })
    .select("id,status,goal,result")
    .single();
  if (error || !task) throw new Error(error?.message ?? "Création de tâche impossible");
  return task;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function runAgentStep(sb: SupabaseClient<any>, taskId: string): Promise<{ status: string }> {
  const db = aws(sb);
  const { data: task, error } = await db.from("aws_tasks").select("*").eq("id", taskId).single();
  if (error || !task) throw new Error("Tâche introuvable");
  if (task.status !== "running") return { status: task.status };
  let site: AwsSiteRow | null = null;
  if (task.site_id) {
    const res = await db.from("aws_sites").select("*").eq("id", task.site_id).maybeSingle();
    site = res.data ?? null;
  }
  // Free URL: reuse an account the agent already created on the same domain.
  if (!site && task.start_url) {
    try {
      const host = new URL(task.start_url).hostname.replace(/^www\./, "");
      const { data: known } = await db.from("aws_sites").select("*").eq("user_id", task.user_id).ilike("url", `%${host}%`).limit(1);
      if (known?.[0]) site = known[0];
    } catch { /* invalid url */ }
  }
  const startUrl = task.start_url ?? site?.url;
  if (!startUrl) {
    await db.from("aws_tasks").update({ status: "failed", result: "Site supprimé." }).eq("id", task.id);
    return { status: "failed" };
  }
  const { data: settings } = await db.from("aws_agent_settings").select("*").eq("user_id", task.user_id).maybeSingle();
  const profile = (settings?.profile ?? {}) as Record<string, string>;
  const vars: Record<string, string> = { ...profile };
  if (profile["FIRST_NAME"] || profile["LAST_NAME"]) vars["FULL_NAME"] = `${profile["FIRST_NAME"] ?? ""} ${profile["LAST_NAME"] ?? ""}`.trim();
  const { runBrowserStep } = await import("./browserless.server");
  const { getUserBrowserlessConfig } = await import("@/lib/browserless.server");
  const { decideNext, normalizeModel } = await import("./agent.server");
  const { resolveAppAiModel } = await import("@/lib/ai-models.server");
  const model = await resolveAppAiModel(sb, task.user_id, "agentwebsky", normalizeModel(settings?.model));
  const steps: AwsStep[] = Array.isArray(task.steps) ? [...task.steps] : [];
  const now = () => new Date().toISOString();
  const save = (patch: Record<string, unknown>) =>
    db.from("aws_tasks").update({ ...patch, updated_at: now() }).eq("id", task.id);

  try {
    const browserless = await getUserBrowserlessConfig(sb, task.user_id);
    // Saved cookies: per task first (most recent), then per site (reused across tasks).
    const { encryptSecret, decryptSecret: dec } = await import("./crypto.server");
    const readCookies = async (enc: string | null | undefined) => {
      if (!enc) return [];
      try { return JSON.parse(await dec(enc)) as Record<string, unknown>[]; } catch { return []; }
    };
    const persist = async (r: { cookies: unknown[]; observation: { url?: string } }) => {
      const patch: Record<string, unknown> = { last_url: r.observation?.url || null };
      if (r.cookies?.length) {
        const enc = await encryptSecret(JSON.stringify(r.cookies));
        patch["cookies_encrypted"] = enc;
        if (site) await db.from("aws_sites").update({ cookies_encrypted: enc }).eq("id", site.id);
      }
      return patch;
    };

    // No live browser: open a fresh one, restore cookies, and resume on the last page.
    if (!task.session_endpoint) {
      const cookies = await readCookies(task.cookies_encrypted ?? site?.cookies_encrypted);
      const resumeUrl = steps.length && task.last_url ? task.last_url : startUrl;
      const r = await runBrowserStep(browserless, null, { action: "goto", url: resumeUrl }, cookies);
      steps.push({ action: "goto", detail: steps.length ? `Reprise sur ${resumeUrl}` : `Ouverture de ${startUrl}`, at: now() });
      await save({
        steps,
        session_endpoint: r.endpoint,
        last_screenshot: r.screenshot,
        last_observation: JSON.stringify(r.observation),
        step_count: (task.step_count ?? 0) + 1,
        ...(await persist(r)),
      });
      return { status: "running" };
    }

    if (task.step_count >= MAX_STEPS) {
      await save({ status: "failed", result: `Arrêt après ${MAX_STEPS} étapes sans confirmation de réussite.` });
      return { status: "failed" };
    }

    const decision = await decideNext({
      goal: task.goal ?? task.command,
      siteName: site?.name ?? startUrl,
      hasCredentials: !!(site?.login_email && site?.password_encrypted),
      hasSignup: !!(settings?.signup_email && settings?.signup_password_encrypted),
      hasGmail: !!settings?.google_refresh_token_encrypted,
      extraPlaceholders: [
        ...Object.keys(vars),
        ...(settings?.card_encrypted ? ["CARD_NUMBER", "CARD_EXP_MONTH", "CARD_EXP_YEAR", "CARD_EXP_DATE", "CARD_CVV", "CARD_HOLDER"] : []),
      ],
      timezone: task.timezone ?? "Europe/Paris",
      history: steps,
      observation: task.last_observation ?? "",
      screenshot: task.last_screenshot ?? "",
      model,
    });

    if (decision.action === "done" || decision.action === "fail") {
      steps.push({ thought: decision.thought, action: decision.action, at: now() });
      await save({ steps, status: decision.action === "done" ? "succeeded" : "failed", result: decision.summary ?? "", session_endpoint: null });
      return { status: decision.action === "done" ? "succeeded" : "failed" };
    }

    // Record account-creation time (used to filter the confirmation email).
    if (decision.action === "mark_signup") {
      const at = now();
      steps.push({ thought: decision.thought, action: "mark_signup", detail: `Compte créé à ${new Date(at).toLocaleTimeString("fr-FR", { timeZone: task.timezone ?? "Europe/Paris" })}`, at });
      await save({ steps, signup_at: at, step_count: task.step_count + 1 });
      // Log the new account in "Mes sites" so the agent can log in next time.
      if (!site && settings?.signup_email && settings?.signup_password_encrypted) {
        try {
          const u = new URL(task.last_url || startUrl);
          await db.from("aws_sites").insert({
            user_id: task.user_id,
            name: u.hostname.replace(/^www\./, ""),
            url: u.origin,
            login_email: settings.signup_email,
            password_encrypted: settings.signup_password_encrypted,
            auto_created: true,
          });
        } catch (e) { console.error("auto site", e); }
      }
      return { status: "running" };
    }

    // Read the confirmation email in Gmail, around the account-creation time.
    if (decision.action === "check_email") {
      if (!settings?.google_refresh_token_encrypted) {
        steps.push({ thought: decision.thought, action: "check_email", error: "Gmail n'est pas connecté dans les paramètres.", at: now() });
        await save({ steps, step_count: task.step_count + 1 });
        return { status: "running" };
      }
      const { decryptSecret } = await import("./crypto.server");
      const { findRecentMails } = await import("./gmail.server");
      const token = await decryptSecret(settings.google_refresh_token_encrypted);
      const since = new Date(task.signup_at ?? task.created_at).getTime();
      const hint = String(decision.query ?? "").slice(0, 100);
      let mails = await findRecentMails(task.user_id, token, since, hint);
      for (let i = 0; i < 2 && mails.length === 0; i++) {
        await new Promise((r) => setTimeout(r, 8000));
        mails = await findRecentMails(task.user_id, token, since, hint);
      }
      const detail = mails.length
        ? mails.map((m) => `De: ${m.from} | Objet: ${m.subject} | ${m.date}\n${m.text.slice(0, 800)}\nLiens: ${m.links.join(" ")}`).join("\n---\n")
        : "Aucun email reçu pour l'instant.";
      steps.push({ thought: decision.thought, action: "check_email", detail: detail.slice(0, 3500), at: now() });
      await save({ steps, step_count: task.step_count + 1 });
      return { status: "running" };
    }

    // Substitute credentials server-side; the AI never sees them.
    let action = decision;
    let detail = "";
    if (decision.action === "type") {
      let text = String(decision.text ?? "");
      const masked = text.includes("{{PASSWORD}}") || text.includes("{{SIGNUP_PASSWORD}}");
      const { decryptSecret } = await import("./crypto.server");
      if (text.includes("{{SIGNUP_EMAIL}}")) text = text.replaceAll("{{SIGNUP_EMAIL}}", settings?.signup_email ?? "");
      if (text.includes("{{SIGNUP_PASSWORD}}"))
        text = text.replaceAll("{{SIGNUP_PASSWORD}}", settings?.signup_password_encrypted ? await decryptSecret(settings.signup_password_encrypted) : "");
      if (text.includes("{{EMAIL}}")) text = text.replaceAll("{{EMAIL}}", site?.login_email ?? "");
      if (text.includes("{{PASSWORD}}"))
        text = text.replaceAll("{{PASSWORD}}", site?.password_encrypted ? await decryptSecret(site.password_encrypted) : "");
      const usesCard = text.includes("{{CARD_");
      for (const [k, v] of Object.entries(vars)) text = text.replaceAll(`{{${k}}}`, v);
      if (usesCard && settings?.card_encrypted) {
        const c = JSON.parse(await decryptSecret(settings.card_encrypted));
        const yy = String(c.exp_year).slice(-2);
        const card: Record<string, string> = {
          CARD_NUMBER: c.number, CARD_EXP_MONTH: c.exp_month, CARD_EXP_YEAR: c.exp_year,
          CARD_EXP_DATE: `${c.exp_month}/${yy}`, CARD_CVV: c.cvv, CARD_HOLDER: c.holder,
        };
        for (const [k, v] of Object.entries(card)) text = text.replaceAll(`{{${k}}}`, v);
      }
      action = { ...decision, text };
      detail = `Saisie dans #${decision.id}: ${masked || usesCard ? "••••••••" : text}`;
    } else if (decision.action === "goto") detail = `Navigation vers ${decision.url}`;
    else if (decision.action === "select") detail = `Choix "${decision.value}" dans #${decision.id}`;
    else if (decision.id) detail = `${decision.action} sur #${decision.id}`;

    let r;
    try {
      r = await runBrowserStep(browserless, task.session_endpoint, action);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      // Session expired -> reopen site, the agent will resume from history.
      if (/404|410|not found|expired|closed/i.test(msg)) {
        steps.push({ thought: decision.thought, action: decision.action, detail, error: "Session expirée, réouverture du site", at: now() });
        await save({ steps, session_endpoint: null });
        return { status: "running" };
      }
      steps.push({ thought: decision.thought, action: decision.action, detail, error: msg.slice(0, 300), at: now() });
      await save({ steps, step_count: task.step_count + 1 });
      return { status: "running" };
    }
    steps.push({ thought: decision.thought, action: decision.action, detail, at: now() });
    await save({
      steps,
      session_endpoint: r.endpoint,
      last_screenshot: r.screenshot,
      last_observation: JSON.stringify(r.observation),
      step_count: task.step_count + 1,
      ...(await persist(r)),
    });
    return { status: "running" };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("agentStep", msg);
    await save({ status: "failed", result: `Erreur: ${msg.slice(0, 500)}` });
    return { status: "failed" };
  }
}