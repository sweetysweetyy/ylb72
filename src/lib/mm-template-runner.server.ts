import { z } from "zod";
import type { Ctx } from "./assistant-apps.server";
import { localDay, templateById, templateInstallSchema, nextTemplateRun, workingDaysSince } from "./mm-templates";
import { checkTemplate } from "./mm-template-install.server";
import { extractTemplateContent, extractedSchema } from "./mm-template-ai.server";

type Row = Record<string, unknown>;
const rowSchema = z.record(z.string(), z.unknown());
const rows = (value: unknown) => z.array(rowSchema).parse(value ?? []);
const str = (value: unknown) => typeof value === "string" ? value : "";
const htmlText = (value: unknown) => str(value).replace(/<[^>]+>/g, " ");
const runtimeSchema = z.object({ version: z.literal(1), startedAt: z.string(), actions: z.record(z.string(), z.object({ status: z.enum(["pending", "done"]), value: z.unknown().optional() })).default({}), cursors: z.record(z.string(), z.object({ at: z.string(), id: z.string() })).default({}), lease: z.object({ id: z.string(), until: z.number() }).optional() });
const configSchema = templateInstallSchema.extend({ version: z.literal(1), startedAt: z.string() });
export function parseNativeTemplate(config: unknown) { const r = rowSchema.safeParse(config); return configSchema.safeParse(r.success ? r.data["nativeTemplate"] : null); }
export async function findNativeTemplate(db: Ctx["db"], automationId: string) {
  const { data, error } = await db.from("mm_triggers").select("config").eq("automation_id", automationId);
  if (error) throw new Error("Impossible de lire la configuration de l’automatisation.");
  for (const r of rows(data)) { const p = parseNativeTemplate(r["config"]); if (p.success) return p.data; }
  return null;
}

export async function runNativeTemplate(ctx: Ctx, automationId: string, config: z.infer<typeof configSchema>, triggerId: string | null) {
  const db = ctx.db, t = templateById(config.templateId), now = new Date(), day = localDay(now, config.timezone), leaseId = crypto.randomUUID();
  const { data: auto, error: autoError } = await db.from("mm_automations").select("state,status").eq("id", automationId).eq("user_id", ctx.userId).maybeSingle();
  if (autoError || !auto) throw new Error("Automatisation introuvable.");
  let snapshot = rowSchema.parse(auto.state ?? {});
  const runtime = runtimeSchema.parse(snapshot["templateRuntime"] ?? { version: 1, startedAt: config.startedAt, actions: {} });
  if (runtime.lease && runtime.lease.until > now.getTime()) return { executionId: "", status: "success" as const, summary: "Exécution déjà en cours." };
  const save = async (initial = false) => {
    if (!initial && runtime.lease?.id !== leaseId) throw new Error("Exécution concurrente interrompue.");
    runtime.lease = { id: leaseId, until: Date.now() + 15 * 60000 };
    const next = { ...snapshot, templateRuntime: runtime };
    const { data, error } = await db.from("mm_automations").update({ state: next }).eq("id", automationId).eq("user_id", ctx.userId).eq("state", JSON.stringify(snapshot)).select("id");
    if (error || !data?.length) throw new Error("L’automatisation est déjà prise en charge ou son état a changé.");
    snapshot = JSON.parse(JSON.stringify(next)) as Row;
  };
  await save(true);
  const { data: execution, error: executionError } = await db.from("mm_executions").insert({ automation_id: automationId, trigger_id: triggerId, status: "running", input: { template: config.templateId, version: 1 } }).select("id").single();
  if (executionError || !execution) { await db.from("mm_automations").update({ status: "paused" }).eq("id", automationId); throw new Error("Impossible d’ouvrir le journal d’exécution."); }
  const executionId = str(execution.id), summary: string[] = [];
  const once = async (key: string, tool: string, input: unknown, fn: () => Promise<unknown>) => {
    const previous = runtime.actions[key];
    if (previous?.status === "done") return previous.value;
    if (previous?.status === "pending") throw new Error("Une action précédente est d’issue incertaine. Vérifiez le journal avant de réinitialiser la mémoire.");
    runtime.actions[key] = { status: "pending" }; await save();
    const { data: action, error } = await db.from("mm_execution_actions").insert({ execution_id: executionId, agent_name: t.title, tool, label: tool, input, status: "running" }).select("id").single();
    if (error || !action) throw new Error("Impossible de journaliser l’action.");
    try {
      const value = await fn();
      if (value && typeof value === "object" && "error" in value) throw new Error(str(value.error) || "Action interrompue.");
      runtime.actions[key] = { status: "done", value }; await save();
      const { error: doneError } = await db.from("mm_execution_actions").update({ status: "success", output: value, finished_at: new Date().toISOString() }).eq("id", action.id);
      if (doneError) throw new Error("Résultat enregistré, mais journal incomplet.");
      return value;
    } catch (e) {
      await db.from("mm_execution_actions").update({ status: "error", error: e instanceof Error ? e.message : "Action interrompue", finished_at: new Date().toISOString() }).eq("id", action.id);
      throw e;
    }
  };
  const native = async (key: string, app: string, action: string, input: unknown) => once(key, `${app}__${action}`, input, async () => { const { runAppAction } = await import("./assistant-apps.server"); return runAppAction(ctx, app, action, input); });
  const analysis = async (key: string, text: string, purpose: string) => extractedSchema.parse(await once(`${key}:analysis`, "lovable_ai__extraire", { purpose }, async () => {
    const { result, usage } = await extractTemplateContent(text, purpose, now.toISOString(), config.timezone);
    const { estimateCostUSD } = await import("./ai-gateway.server");
    const input = usage?.input_tokens ?? 0, output = usage?.output_tokens ?? 0;
    await db.from("mm_execution_costs").insert({ execution_id: executionId, automation_id: automationId, user_id: ctx.userId, model: "openai/gpt-6-astra", provider: "lovable_ai", input_tokens: input, output_tokens: output, cost_usd: estimateCostUSD("openai/gpt-6-astra", input, output) });
    return result;
  }));
  const due = (v: string | null) => v && /^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(v) && Number.isFinite(Date.parse(v)) ? v : undefined;
  const tasksFrom = async (key: string, extracted: z.infer<typeof extractedSchema>, source: string) => {
    for (const [index, a] of extracted.actions.entries()) await native(`${key}:task:${index}`, "skytask", "creer_tache", { title: a.title, description: `${a.detail}\n\nSource : ${source}`, priority: a.priority, ...(due(a.due) ? { due_at: due(a.due) } : {}) });
  };
  const readAll = async (table: string, fields: string, filter: (q: any) => any) => {
    const list: Row[] = [];
    for (let offset = 0; offset < 5000; offset += 200) {
      const { data, error } = await filter(db.from(table).select(fields).eq("user_id", ctx.userId)).order("id").range(offset, offset + 199);
      if (error) throw new Error(`Lecture ${table} impossible.`);
      const chunk = rows(data); list.push(...chunk); if (chunk.length < 200) return list;
    }
    throw new Error("Trop d’éléments pour une synthèse complète ; réduisez le périmètre.");
  };
  const fresh = async (table: string, fields: string, filter?: (q: any) => any) => {
    const cursor = runtime.cursors[table];
    let q = db.from(table).select(fields).eq("user_id", ctx.userId);
    q = cursor ? q.or(`created_at.gt.${cursor.at},and(created_at.eq.${cursor.at},id.gt.${cursor.id})`) : q.gt("created_at", config.startedAt);
    if (filter) q = filter(q);
    const { data, error } = await q.order("created_at").order("id").limit(10);
    if (error) throw new Error(`Lecture ${table} impossible.`);
    return rows(data);
  };
  const advance = async (table: string, r: Row) => { runtime.cursors[table] = { at: str(r["created_at"]), id: str(r["id"]) }; await save(); };
  try {
    await checkTemplate(ctx, config);
    if (Object.values(runtime.actions).some((a) => a.status === "pending")) throw new Error("Une action est d’issue incertaine ; vérifiez le journal avant toute reprise.");
    if (t.id === "inbox") {
      const messages = await fresh("sendy_mail_messages", "id,created_at,subject,from_address,body_text,body_html", (q) => q.eq("folder", "inbox"));
      for (const m of messages) {
        const key = `mail:${str(m["id"])}`;
        const a = await analysis(key, `Expéditeur : ${str(m["from_address"])}\nObjet : ${str(m["subject"])}\n${str(m["body_text"]) || htmlText(m["body_html"])}`, "Extraire les demandes concrètes adressées au destinataire de cet e-mail.");
        await tasksFrom(key, a, `${str(m["from_address"])} — ${str(m["subject"])} — Sendy ${str(m["id"])}`);
        await advance("sendy_mail_messages", m);
        summary.push(`${a.actions.length} tâche(s) pour ${str(m["subject"])}`);
      }
    } else if (t.id === "brief") {
      const until = new Date(now.getTime() + Number(config.values["lead"]) * 60000).toISOString();
      const appointments = await readAll("calendsky_appointments", "id,title,client,start_at,end_at,notes,status", (q) => q.gt("start_at", now.toISOString()).lte("start_at", until).neq("status", "annule"));
      for (const a of appointments) {
        const key = `brief:${str(a["id"])}:${str(a["start_at"])}`;
        if (runtime.actions[key]?.status === "done") continue;
        const client = str(a["client"]), email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(client) ? client.toLowerCase() : "";
        const { data: contacts, error } = email ? await db.from("biz_contacts").select("id,first_name,last_name,company,email").eq("user_id", ctx.userId).ilike("email", email) : { data: [], error: null };
        if (error) throw new Error("Lecture du contact impossible.");
        const contact = rows(contacts).length === 1 ? rows(contacts)[0] : undefined;
        const notes = contact ? await readAll("biz_interactions", "content,created_at,id", (q) => q.eq("contact_id", contact["id"])) : [];
        const messages = email ? await readAll("sendy_mail_messages", "id,subject,from_address,to_addresses,body_text,created_at", (q) => q.or(`from_address.eq.${email},to_addresses.eq.${email}`).in("folder", ["inbox", "sent"])) : [];
        messages.sort((x, y) => str(y["created_at"]).localeCompare(str(x["created_at"])));
        const text = [`Rendez-vous : ${str(a["title"])}`, `Début : ${str(a["start_at"])}`, `Client : ${client}`, `Notes : ${str(a["notes"])}`, contact ? `Contact : ${str(contact["first_name"])} ${str(contact["last_name"])} — ${str(contact["company"])}` : "Contact non identifié de façon certaine.", ...notes.slice(-3).map((n) => str(n["content"])), ...messages.slice(0, 3).map((m) => `${str(m["subject"])} : ${str(m["body_text"]).slice(0, 1500)}`)].join("\n\n");
        await native(key, "skytask", "creer_note", { title: `Préparation — ${str(a["title"])}`, content: text }); summary.push(`Mémo préparé : ${str(a["title"])}`);
      }
    } else if (t.id === "meeting") {
      for (const m of await fresh("calendsky_meetings", "id,title,actions,created_at")) {
        const actions = z.array(z.object({ task: z.string(), owner: z.string().optional(), deadline: z.string().optional() })).safeParse(m["actions"] ?? []);
        if (!actions.success) throw new Error("Les actions du mémo sont mal structurées : vérifiez MemoTrack.");
        for (const [i, a] of actions.data.entries()) {
          const deadline = a.deadline && /^\d{4}-\d{2}-\d{2}$/.test(a.deadline) && Number.isFinite(Date.parse(a.deadline)) ? a.deadline : null;
          await native(`meeting:${str(m["id"])}:${i}`, "noject", "creer_tache", { project_id: config.values["project"], title: a.task, description: `Mémo : ${str(m["title"])} (${str(m["id"])})\nResponsable cité : ${a.owner ?? "non précisé"}\nÉchéance citée : ${a.deadline ?? "non précisée"}`, ...(deadline ? { due_date: deadline } : {}) });
        }
        await advance("calendsky_meetings", m); summary.push(`${actions.data.length} action(s) de ${str(m["title"])}`);
      }
    } else if (t.id === "quotes") {
      for (const quote of await readAll("sv_documents", "id,number,title,client,status,history,total_ttc", (q) => q.eq("type", "quote").eq("status", "sent"))) {
        const history = z.array(rowSchema).safeParse(quote["history"]);
        const sent = history.success ? history.data.filter((h) => /envoy|sent/i.test(str(h["label"]))).map((h) => str(h["at"])).filter((d) => Number.isFinite(Date.parse(d))).sort().pop() : undefined;
        const client = rowSchema.safeParse(quote["client"]), email = client.success ? str(client.data["email"]) : "", number = str(quote["number"]);
        if (!sent || !email || !number) { summary.push(`Devis ${number || str(quote["id"])} : date d’envoi ou destinataire manquant.`); continue; }
        if (workingDaysSince(localDay(new Date(sent), config.timezone), day) < Number(config.values["days"])) continue;
        const key = `quote:${str(quote["id"])}:${sent}`;
        if (runtime.actions[key]?.status === "done") continue;
        const replies = await readAll("sendy_mail_messages", "id,subject,body_text", (q) => q.eq("folder", "inbox").ilike("from_address", email).gt("created_at", sent));
        if (replies.some((r) => `${str(r["subject"])} ${str(r["body_text"])}`.includes(number))) { summary.push(`Devis ${number} : réponse identifiée, pas de relance.`); continue; }
        const { data: current, error } = await db.from("sv_documents").select("status").eq("id", quote["id"]).eq("user_id", ctx.userId).maybeSingle();
        if (error) throw new Error("Vérification du devis impossible."); if (current?.status !== "sent") continue;
        await native(key, "sendy", "preparer_brouillon_email", { to: email, subject: `Suivi de votre devis ${number}`, body: `Bonjour,\n\nJe reviens vers vous au sujet du devis ${number}${str(quote["title"]) ? ` — ${str(quote["title"])}` : ""}. Avez-vous pu en prendre connaissance ? Je reste disponible pour répondre à vos questions.\n\nBien cordialement` });
        summary.push(`Brouillon préparé : ${number}`);
      }
    } else if (t.id === "closing") {
      const tomorrow = new Date(`${day}T12:00:00Z`); do { tomorrow.setUTCDate(tomorrow.getUTCDate() + 1); } while ([0, 6].includes(tomorrow.getUTCDay()));
      const nextDay = tomorrow.toISOString().slice(0, 10);
      const tasks = await readAll("skytask_tasks", "id,title,status,priority,due_at", (q) => q.neq("status", "done"));
      const appointments = await readAll("calendsky_appointments", "id,title,start_at,status", (q) => q.neq("status", "annule"));
      const score = (r: Row) => (str(r["due_at"]) && Date.parse(str(r["due_at"])) < now.getTime() ? 100 : 0) + (r["priority"] === "high" ? 10 : 0);
      tasks.sort((a, b) => score(b) - score(a) || str(a["due_at"]).localeCompare(str(b["due_at"])));
      const meetings = appointments.filter((a) => localDay(new Date(str(a["start_at"])), config.timezone) === nextDay).sort((a, b) => str(a["start_at"]).localeCompare(str(b["start_at"])));
      const content = `Bilan du ${day}\n${tasks.length} tâche(s) encore ouvertes.\n\nTrois priorités proposées pour ${nextDay} :\n${tasks.slice(0, 3).map((a) => `• ${str(a["title"])}${a["due_at"] ? ` — échéance ${str(a["due_at"])}` : ""}`).join("\n") || "Aucune tâche ouverte."}\n\nRendez-vous :\n${meetings.map((a) => `• ${new Date(str(a["start_at"])).toLocaleTimeString("fr-FR", { timeZone: config.timezone, hour: "2-digit", minute: "2-digit" })} — ${str(a["title"])}`).join("\n") || "Aucun rendez-vous."}\n\nL’agenda et les tâches n’ont pas été modifiés.`;
      await native(`closing:${day}`, "skytask", "creer_note", { title: `Bilan de journée — ${day}`, content }); summary.push("Bilan privé enregistré.");
    } else if (t.id === "files") {
      for (const f of await fresh("skycloud_files", "id,name,size,storage_path,encrypted,mime_type,created_at", (q) => q.eq("folder_id", config.values["source"]).is("deleted_at", null).eq("mime_type", "application/pdf"))) {
        const key = `file:${str(f["id"])}`;
        if (f["encrypted"] || Number(f["size"]) > 10 * 1024 * 1024) { await native(`${key}:review`, "skytask", "creer_note", { title: `Justificatif à vérifier — ${str(f["name"])}`, content: "PDF chiffré ou supérieur à 10 Mo. Fichier conservé dans le dossier d’entrée." }); await advance("skycloud_files", f); continue; }
        const { readSource } = await import("./automation-sources.server");
        const source = await readSource(ctx, str(f["id"]), "pdf");
        const { extractText } = await import("unpdf");
        const text = await extractText(new Uint8Array(await source.blob.arrayBuffer()), { mergePages: true });
        const extracted = text.text.trim().length > 30 ? await analysis(key, text.text, "Identifier la date de facture AAAA-MM-JJ, l’émetteur et le montant TTC explicites. Ne pas créer d’actions.") : null;
        if (!extracted?.issuer || !extracted.date || !/^\d{4}-\d{2}-\d{2}$/.test(extracted.date) || !Number.isFinite(Date.parse(extracted.date)) || extracted.amount === null || !Number.isFinite(extracted.amount)) {
          await native(`${key}:review`, "skytask", "creer_note", { title: `Justificatif à vérifier — ${str(f["name"])}`, content: "Texte insuffisant ou date/émetteur/montant non identifiables avec certitude. Fichier original conservé." });
        } else {
          const name = `${extracted.date}_${extracted.issuer.replace(/[^\p{L}\p{N} ._-]/gu, "").slice(0, 70)}_${extracted.amount.toFixed(2)}TTC_${str(f["id"]).slice(0, 8)}.pdf`;
          await once(`${key}:move`, "skycloud__classer_justificatif", { file_id: f["id"], name, folder_id: config.values["folder"] }, async () => {
            const { data: dup, error: dupError } = await db.from("skycloud_files").select("id").eq("user_id", ctx.userId).eq("folder_id", config.values["folder"]).eq("name", name).is("deleted_at", null);
            if (dupError || dup?.length) throw new Error("Fichier de destination existant ou non vérifiable : aucun remplacement.");
            const { data, error } = await db.from("skycloud_files").update({ name, folder_id: config.values["folder"] }).eq("id", f["id"]).eq("user_id", ctx.userId).eq("folder_id", config.values["source"]).select("id");
            if (error || !data?.length) throw new Error("Classement interrompu ; le fichier a changé."); return { id: f["id"], name };
          }); summary.push(`Classé : ${name}`);
        }
        await advance("skycloud_files", f);
      }
    } else if (t.id === "capture") {
      for (const n of await fresh("skytask_notes", "id,title,content,created_at", (q) => q.ilike("title", `${(config.values["prefix"] ?? "À traiter :").replace(/[%_\\]/g, "\\$&")}%`))) {
        const key = `capture:${str(n["id"])}`;
        const a = await analysis(key, `${str(n["title"])}\n${str(n["content"])}`, "Structurer fidèlement cette note en sections lisibles ; extraire uniquement les tâches explicitement demandées.");
        await native(`${key}:document`, "skydoc", "creer_document", { title: str(n["title"]).slice((config.values["prefix"] ?? "").length).trim() || "Note structurée", content: `${a.summary}\n\nSource : note SkyTask ${str(n["id"])}. La note originale est conservée.` });
        await tasksFrom(key, a, `Note SkyTask ${str(n["id"])}`); await advance("skytask_notes", n); summary.push("Note structurée et actions enregistrées.");
      }
    } else if (t.id === "weekly") {
      const projectTasks = await readAll("noject_tasks", "id,title,status,due_date,priority", (q) => q.eq("project_id", config.values["project"]));
      const done = projectTasks.filter((x) => x["status"] === "termine"), blocked = projectTasks.filter((x) => x["status"] === "bloque"), late = projectTasks.filter((x) => x["status"] !== "termine" && str(x["due_date"]) && str(x["due_date"]).slice(0, 10) < day);
      const details = [...new Map([...blocked, ...late].map((x) => [str(x["id"]), x])).values()];
      const message = `Point projet — ${day}\n${projectTasks.length} tâches · ${done.length} terminées · ${blocked.length} bloquées · ${late.length} en retard.\n\n${details.slice(0, 30).map((x) => `• ${str(x["title"])} — ${str(x["status"])}${x["due_date"] ? ` — échéance ${str(x["due_date"])}` : ""}`).join("\n") || "Aucun blocage ni retard identifié."}${details.length > 30 ? `\n${details.length - 30} autres éléments à consulter dans Noject.` : ""}\nProjet Noject : ${config.values["project"]}`;
      await native(`weekly:${day}`, "skytalky", "poster_message", { canal: config.values["channel"], message }); summary.push("Point projet publié dans SkyTalky.");
    } else if (t.id === "unpaid") {
      for (const inv of await readAll("sv_documents", "id,number,title,client,status,due_date,total_ttc", (q) => q.eq("type", "invoice").eq("status", "sent").not("due_date", "is", null).lt("due_date", day))) {
        const due = str(inv["due_date"]).slice(0, 10), number = str(inv["number"]);
        if (workingDaysSince(due, day) < Number(config.values["days"])) continue;
        const client = rowSchema.safeParse(inv["client"]), email = client.success ? str(client.data["email"]) : "";
        if (!email || !number) { summary.push(`Facture ${number || str(inv["id"])} : destinataire manquant.`); continue; }
        const key = `unpaid:${str(inv["id"])}:${due}`;
        if (runtime.actions[key]?.status === "done") continue;
        await native(key, "sendy", "preparer_brouillon_email", { to: email, subject: `Rappel : facture ${number}`, body: `Bonjour,\n\nSauf erreur de notre part, la facture ${number} d’un montant de ${Number(inv["total_ttc"] ?? 0).toFixed(2)} € TTC, échue le ${due}, reste à régler. Si le paiement a déjà été effectué, merci de ne pas tenir compte de ce message.\n\nBien cordialement` });
        summary.push(`Brouillon de relance : ${number}`);
      }
    } else if (t.id === "cards") {
      for (const c of await fresh("biz_contacts", "id,first_name,last_name,company,email,phone,title,met_context,created_at")) {
        const key = `card:${str(c["id"])}`, name = `${str(c["first_name"])} ${str(c["last_name"])}`.trim() || str(c["email"]) || "Nouveau contact";
        await once(`${key}:crm`, "crm__creer_opportunite", { contact: c["id"] }, async () => {
          const { data, error } = await db.from("crm_opportunities").insert({ user_id: ctx.userId, name: `${str(c["company"]) || name} — nouvelle rencontre`, company: str(c["company"]) || null, contact_name: name, contact_email: str(c["email"]) || null, contact_phone: str(c["phone"]) || null, description: `Contact Biz Contacts ${str(c["id"])}${str(c["met_context"]) ? `\nContexte : ${str(c["met_context"])}` : ""}`, stage: "lead" }).select("id").single();
          if (error) throw new Error("Création de l’opportunité impossible."); return data;
        });
        await native(`${key}:task`, "skytask", "creer_tache", { title: `Recontacter ${name}`, description: `${str(c["title"])} ${str(c["company"])}\n${str(c["email"])} ${str(c["phone"])}`.trim(), priority: "high", due_at: new Date(now.getTime() + 48 * 3600000).toISOString() });
        await advance("biz_contacts", c); summary.push(`Opportunité créée : ${name}`);
      }
    } else if (t.id === "reminder") {
      const tomorrow = new Date(`${day}T12:00:00Z`); do { tomorrow.setUTCDate(tomorrow.getUTCDate() + 1); } while ([0, 6].includes(tomorrow.getUTCDay()));
      const nextDay = tomorrow.toISOString().slice(0, 10);
      const list = await readAll("calendsky_appointments", "id,title,client,start_at,location,status", (q) => q.gt("start_at", now.toISOString()).lt("start_at", new Date(tomorrow.getTime() + 2 * 86400000).toISOString()).neq("status", "annule"));
      for (const a of list.filter((x) => localDay(new Date(str(x["start_at"])), config.timezone) === nextDay)) {
        const email = str(a["client"]).trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) continue;
        const key = `reminder:${str(a["id"])}:${str(a["start_at"])}`;
        if (runtime.actions[key]?.status === "done") continue;
        const when = new Date(str(a["start_at"])).toLocaleString("fr-FR", { timeZone: config.timezone, weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
        await native(key, "sendy", "envoyer_email_sendy", { to: email, subject: `Rappel de votre rendez-vous — ${when}`, text: `Bonjour,\n\nJe vous confirme notre rendez-vous « ${str(a["title"])} » prévu le ${when}${str(a["location"]) ? `, lieu : ${str(a["location"])}` : ""}.\n\nEn cas d’empêchement, merci de me prévenir en répondant à ce message.\n\nBien cordialement` });
        summary.push(`Rappel envoyé : ${str(a["title"])}`);
      }
    } else if (t.id === "deliverables") {
      for (const m of await fresh("st_tasks", "id,title,brief,result,status,created_at", (q) => q.not("result", "is", null))) {
        const key = `deliverable:${str(m["id"])}`, result = str(m["result"]);
        if (!result.trim()) { await advance("st_tasks", m); continue; }
        await native(`${key}:doc`, "skydoc", "creer_document", { title: `Livrable — ${str(m["title"])}`, content: `${str(m["brief"]) ? `Brief : ${str(m["brief"])}\n\n` : ""}${result}` });
        await native(`${key}:post`, "skytalky", "poster_message", { canal: config.values["channel"], message: `Mission terminée : ${str(m["title"])}\n${result.slice(0, 400)}${result.length > 400 ? "…" : ""}\nLivrable complet archivé dans SkyDoc.` });
        await advance("st_tasks", m); summary.push(`Livrable partagé : ${str(m["title"])}`);
      }
    } else if (t.id === "purchases") {
      for (const d of await readAll("sa_documents", "id,number,title,contact,total_ttc,currency,delivery_date", (q) => q.eq("type", "order").eq("reception_ok", true))) {
        const key = `purchase:${str(d["id"])}`;
        if (runtime.actions[key]?.status === "done") continue;
        const contact = rowSchema.safeParse(d["contact"]), vendor = contact.success ? str(contact.data["company"]) || str(contact.data["name"]) : "";
        await once(key, "noject__creer_depense", { order: d["id"] }, async () => {
          const { data: dup } = await db.from("noject_expenses").select("id").eq("user_id", ctx.userId).eq("project_id", config.values["project"]).ilike("description", `%SkyAchat ${str(d["id"])}%`);
          if (dup?.length) return { id: dup[0]!.id, existing: true };
          const { data, error } = await db.from("noject_expenses").insert({ user_id: ctx.userId, project_id: config.values["project"], amount: Number(d["total_ttc"] ?? 0), currency: str(d["currency"]) || "EUR", vendor: vendor || null, category: "Achats", expense_date: str(d["delivery_date"]).slice(0, 10) || day, description: `Commande ${str(d["number"])}${str(d["title"]) ? ` — ${str(d["title"])}` : ""} (SkyAchat ${str(d["id"])})` }).select("id").single();
          if (error) throw new Error("Création de la dépense impossible."); return data;
        });
        summary.push(`Dépense reportée : ${str(d["number"])}`);
      }
    } else if (t.id === "prospects") {
      for (const l of await fresh("ky_leads", "id,company_name,email,website,sector,city,summary,approach,contacts,created_at")) {
        const key = `prospect:${str(l["id"])}`, company = str(l["company_name"]);
        const contacts = z.array(rowSchema).safeParse(l["contacts"]), first = contacts.success ? contacts.data[0] : undefined;
        const email = str(first?.["email"]) || str(l["email"]), person = str(first?.["name"]);
        await once(`${key}:crm`, "crm__creer_opportunite", { lead: l["id"] }, async () => {
          const { data, error } = await db.from("crm_opportunities").insert({ user_id: ctx.userId, name: company, company, contact_name: person || null, contact_email: email || null, description: `${str(l["summary"])}\nSecteur : ${str(l["sector"])} · ${str(l["city"])}\nProspect KOOKY ${str(l["id"])}`.trim(), stage: "lead" }).select("id").single();
          if (error) throw new Error("Création de l’opportunité impossible."); return data;
        });
        if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) await native(`${key}:draft`, "sendy", "preparer_brouillon_email", { to: email, subject: `Prise de contact — ${company}`, body: `Bonjour${person ? ` ${person}` : ""},\n\n${str(l["approach"]) || `Je me permets de vous contacter car l’activité de ${company} a retenu mon attention.`}\n\nSeriez-vous disponible pour un court échange ?\n\nBien cordialement` });
        await advance("ky_leads", l); summary.push(`Prospect ajouté : ${company}`);
      }
    }
    const text = summary.join("\n") || "Aucun nouvel élément à traiter.";
    const { error } = await db.from("mm_executions").update({ status: "success", finished_at: new Date().toISOString(), output: { summary: text } }).eq("id", executionId); if (error) throw error;
    if (triggerId) await db.from("mm_triggers").update({ consecutive_failures: 0, last_error: null, next_run_at: nextTemplateRun(config).toISOString() }).eq("id", triggerId);
    return { executionId, status: "success" as const };
  } catch (e) {
    const error = e instanceof Error ? e.message : "Exécution interrompue.";
    await db.from("mm_executions").update({ status: "error", error, finished_at: new Date().toISOString() }).eq("id", executionId);
    await db.from("mm_automations").update({ status: "paused" }).eq("id", automationId).eq("user_id", ctx.userId);
    await db.from("mm_triggers").update({ enabled: false, last_error: error }).eq("automation_id", automationId);
    return { executionId, status: "error" as const, error };
  } finally {
    const released = { ...runtime }; delete released.lease;
    await db.from("mm_automations").update({ state: { ...snapshot, templateRuntime: released } }).eq("id", automationId).eq("user_id", ctx.userId).eq("state", JSON.stringify(snapshot));
  }
}
