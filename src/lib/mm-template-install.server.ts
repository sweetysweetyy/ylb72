import type { Ctx } from "./assistant-apps.server";
import { templateById, validateTemplateSettings, nextTemplateRun, templateCron, type TemplateSettings } from "./mm-templates";

const tables: Record<string, string> = { sendy: "sendy_mail_messages", skytask: "skytask_tasks", calendsky: "calendsky_appointments", bizcontacts: "biz_contacts", memotrack: "calendsky_meetings", noject: "noject_projects", skyvente: "sv_documents", skycloud: "skycloud_files", skydoc: "skydoc_documents", skytalky: "skt_channels" };
export async function templateResources(ctx: Ctx) {
  const options = await Promise.all([
    ctx.db.from("skycloud_folders").select("id,name").eq("user_id", ctx.userId).order("name"),
    ctx.db.from("noject_projects").select("id,name").eq("user_id", ctx.userId).order("name"),
    ctx.db.from("skt_channels").select("id,name").order("name"),
  ]);
  return { folders: options[0]?.error ? [] : options[0]?.data ?? [], projects: options[1]?.error ? [] : options[1]?.data ?? [], channels: options[2]?.error ? [] : options[2]?.data ?? [] } as { folders: { id: string; name: string }[]; projects: { id: string; name: string }[]; channels: { id: string; name: string }[] };
}
export async function checkTemplate(ctx: Ctx, raw: TemplateSettings) {
  const settings = validateTemplateSettings(raw), template = templateById(settings.templateId);
  for (const app of template.apps) {
    const table = tables[app]; if (!table) throw new Error(`Application non prise en charge : ${app}.`);
    const { error } = await ctx.db.from(table).select("id").limit(1);
    if (error) throw new Error(`Accès à ${app} indisponible. Vérifiez votre configuration et vos droits.`);
  }
  const resources = await templateResources(ctx);
  for (const field of template.fields) {
    const list = field.kind === "folder" ? resources.folders : field.kind === "project" ? resources.projects : field.kind === "channel" ? resources.channels : null;
    if (list && !list.some((r) => r.id === settings.values[field.key])) throw new Error(`${field.label} : élément introuvable ou inaccessible.`);
  }
  if (template.apps.includes("sendy")) {
    const { data, error } = await ctx.db.from("sendy_mailboxes").select("id").eq("user_id", ctx.userId).limit(1);
    if (error || !data?.length) throw new Error("Configurez d’abord votre boîte Sendy.");
  }
  const { buildLabAgentTools } = await import("./assistant-apps.server");
  const available = new Set(buildLabAgentTools(template.apps).map((a) => a.name));
  const required: Record<string, string[]> = {
    inbox: ["skytask__creer_tache"], brief: ["skytask__creer_note"], meeting: ["noject__creer_tache"], quotes: ["sendy__preparer_brouillon_email"], closing: ["skytask__creer_note"], files: ["skytask__creer_note"], capture: ["skydoc__creer_document", "skytask__creer_tache"], weekly: ["skytalky__poster_message"], unpaid: ["sendy__preparer_brouillon_email"], cards: ["skytask__creer_tache"], reminder: ["sendy__envoyer_email_sendy"], deliverables: ["skydoc__creer_document", "skytalky__poster_message"], prospects: ["sendy__preparer_brouillon_email"],
  };
  // Files review notes are a built-in safety output.
  const safetyTools = new Set(buildLabAgentTools(["skytask"]).map((a) => a.name));
  for (const name of required[template.id] ?? []) if (!available.has(name) && !(template.id === "files" && safetyTools.has(name))) throw new Error(`Outil requis indisponible : ${name}.`);
  return settings;
}
export async function installTemplate(ctx: Ctx, raw: TemplateSettings) {
  const settings = await checkTemplate(ctx, raw), t = templateById(settings.templateId);
  const { data: existing } = await ctx.db.from("mm_automations").select("id,status").eq("id", settings.installationId).eq("user_id", ctx.userId).maybeSingle();
  if (existing) { if (existing.status === "active") return { id: existing.id as string }; throw new Error("Une installation est déjà en cours. Rechargez la page."); }
  const now = new Date().toISOString();
  const { error } = await ctx.db.from("mm_automations").insert({ id: settings.installationId, user_id: ctx.userId, name: t.title, description: t.description, status: "draft", timezone: settings.timezone, state: { templateRuntime: { version: 1, startedAt: now, actions: {} } }, prompt: `Modèle natif ${t.id} v1`, model: "openai/gpt-6-astra" });
  if (error) throw new Error("Impossible de créer l’automatisation.");
  try {
    const instructions = t.steps.map((s, i) => `${i + 1}. ${s}`).join("\n") + `\nRéglages validés : ${JSON.stringify(settings.values)}\nExécution native déterministe v1 ; les outils et la logique ne sont pas générés par l’IA.`;
    const { error: a } = await ctx.db.from("mm_agents").insert({ automation_id: settings.installationId, name: t.title, role: "Modèle natif préconfiguré", instructions, services: t.apps, order: 0 });
    if (a) throw a;
    const { error: tr } = await ctx.db.from("mm_triggers").insert({ automation_id: settings.installationId, type: "cron", cron_expr: templateCron(settings), config: { nativeTemplate: { ...settings, version: 1, startedAt: now } }, enabled: false, next_run_at: nextTemplateRun(settings).toISOString() });
    if (tr) throw tr;
    const { error: active } = await ctx.db.from("mm_automations").update({ status: "active" }).eq("id", settings.installationId).eq("user_id", ctx.userId);
    if (active) throw active;
    const { error: enabled } = await ctx.db.from("mm_triggers").update({ enabled: true }).eq("automation_id", settings.installationId);
    if (enabled) throw enabled;
    return { id: settings.installationId };
  } catch {
    await ctx.db.from("mm_triggers").delete().eq("automation_id", settings.installationId);
    await ctx.db.from("mm_agents").delete().eq("automation_id", settings.installationId);
    await ctx.db.from("mm_automations").delete().eq("id", settings.installationId).eq("user_id", ctx.userId);
    throw new Error("Installation interrompue ; aucune automatisation n’a été activée.");
  }
}
