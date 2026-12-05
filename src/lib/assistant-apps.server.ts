import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { applications } from "./laboratory";
import { buildAllTools } from "./google-tools.server";
import type { AuraAttachment } from "./aura-attachments";
import { skyActions } from "./assistant-sky-actions.server";
import { moreActions } from "./assistant-more-actions.server";
import { workflowActions } from "./assistant-workflow-actions.server";
import { tepActions } from "./assistant-tep-actions.server";
import { labOperations } from "./assistant-lab-operations.server";
import { supportActions } from "./assistant-support-actions.server";
import { commerceActions } from "./assistant-commerce-actions.server";
import { bridgeActions } from "./assistant-bridge-actions.server";
import { crossActions } from "./assistant-cross-actions.server";
import { executeToolOnce, readOnlyTool } from './tool-execution.server';
import { ACTION_BASE_CLIENT, hardenToolGroup, strictToolInput } from './cross-app-rules.server';

// Names + descriptions of every Google Workspace tool (Gmail, Agenda, Drive, Docs, Sheets, Slides, Forms, Tâches, Contacts, Blogger).
const googleToolCatalog = Object.entries(buildAllTools("00000000-0000-0000-0000-000000000000", "voice")).map(([name, t]) => ({ name, description: (t as { description?: string }).description ?? "" }));

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Ctx = { db: SupabaseClient<any, "public", any>; userId: string; attachments?: AuraAttachment[] };
export type Action = { description: string; input: z.ZodObject<any>; run: (ctx: Ctx, input: any) => Promise<unknown> };

/**
 * Actions the voice assistant can execute, per app key.
 * Every app in the lab catalog is automatically known to the assistant (name + description);
 * add an entry here with the app's key to let the assistant perform tasks in it.
 */
/** Lab tool rules 2 and 3: every query is scoped to the caller's user_id and every write runs once (executeToolOnce). */
export function hardenLabActions(app: string, actions: Record<string, Action>): Record<string, Action> {
  return Object.fromEntries(Object.entries(actions).map(([name, def]) => [name, {
    ...def,
    run: (ctx: Ctx, input: any) => {
      const scoped = { ...ctx, db: scopedClient(ctx.db, ctx.userId) };
      return readOnlyTool(name) ? def.run(scoped, input) : executeToolOnce(ctx.userId, `${app}__${name}`, input, () => def.run(scoped, input));
    },
  }]));
}

const appActions: Record<string, Record<string, Action>> = {
  smartteams: {
    ouvrir_tableau: {
      description: "Ouvrir le tableau Smart Teams des équipes d'agents IA.",
      input: z.object({}),
      run: async () => ({ open: "/smartteams" }),
    },
    lire_equipes: {
      description: "Lire les équipes, agents, missions et livrables Smart Teams de l'utilisateur.",
      input: z.object({}),
      run: async ({ db, userId }) => {
        const [teams, agents, tasks] = await Promise.all([
          db.from("st_teams").select("id,name,department,mission").eq("user_id", userId),
          db.from("st_agents").select("id,name,role,team_id,status").eq("user_id", userId),
          db.from("st_tasks").select("id,title,status,result").eq("user_id", userId).limit(30),
        ]);
        if (teams.error || agents.error || tasks.error) throw new Error("Lecture des équipes impossible.");
        return { teams: teams.data, agents: agents.data, tasks: tasks.data, open: "/smartteams" };
      },
    },
    creer_mission_smartteams: {
      description: "Créer une mission (tâche) réelle pour une équipe Smart Teams. team = nom de l'équipe, agent = nom d'agent facultatif.",
      input: z.object({ team: z.string().trim().min(1).describe('Nom de l’équipe Smart Teams.'), title: z.string().trim().min(1).describe('Titre de la mission.'), brief: z.string().optional().describe('Instructions ; défaut chaîne vide.'), agent: z.string().optional().describe('Nom de l’agent ; absent : aucune affectation individuelle.') }).strict(),
      run: async ({ db, userId }, i) => {
        const { data: all } = await db.from("st_teams").select("id,name").eq("user_id", userId).order("created_at", { ascending: true });
        if (!all?.length) return { error: "Aucune équipe Smart Teams : créez d'abord une équipe." };
        const norm = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\b(equipe|team)\b/g, "").replace(/[^a-z0-9]+/g, " ").trim();
        const want = norm(i.team);
        const match = all.find((t) => norm(t.name) === want)
          ?? all.find((t) => want && (norm(t.name).includes(want) || want.includes(norm(t.name))))
          ?? all.find((t) => want.split(" ").some((w) => w.length > 2 && norm(t.name).split(" ").includes(w)));
        const team = match ?? all[0];
        if (!team) return { error: "Aucune équipe Smart Teams." };
        const note = match ? undefined : `Équipe « ${i.team} » introuvable : mission affectée à « ${team.name} ».`;
        let agentId: string | null = null;
        if (i.agent) {
          const { data: a } = await db.from("st_agents").select("id").eq("user_id", userId).eq("team_id", team.id).ilike("name", `%${i.agent}%`).limit(2);
          if (a?.length !== 1) throw new Error("Agent introuvable ou ambigu dans cette équipe.");
          agentId = a?.[0]?.id ?? null;
        }
        const payload = { team_id: team.id, title: i.title.slice(0, 200), brief: i.brief ?? "", agent_id: agentId };
        return executeToolOnce(userId, 'smartteams__creer_mission_smartteams', payload, async () => {
          const { data, error } = await db.from("st_tasks").insert({ user_id: userId, ...payload }).select("id,title").single();
          if (error) throw new Error(error.message);
          return { ...data, team: team.name, ...(note ? { note } : {}), open: "/smartteams" };
        });
      },
    },
  },
  ocktavus: {
    joindre_fichier: {
      description: "Importer le fichier original joint à Aura dans Google Drive. attachment_index est l'index de la pièce jointe ; folder_id est le dossier cible facultatif.",
      input: z.object({ attachment_index: z.number().int().min(0).describe("Index du fichier joint à importer."), folder_id: z.string().min(1).optional().describe("Dossier Google Drive cible ; absent : racine du Drive.") }).strict(),
      run: async ({ userId, attachments }, i) => {
        const file = attachments?.[i.attachment_index];
        if (!file) throw new Error("Pièce jointe introuvable.");
        const { googleFetch } = await import("./google.server");
        const metadata = { name: file.name, ...(i.folder_id ? { parents: [i.folder_id] } : {}) };
        const boundary = `aura_${crypto.randomUUID()}`;
        const binary = Uint8Array.from(atob(file.data), c => c.charCodeAt(0));
        const body = new Blob([`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: ${file.mime}\r\n\r\n`, binary, `\r\n--${boundary}--`]);
        return googleFetch(userId, "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink", { method: "POST", headers: { "Content-Type": `multipart/related; boundary=${boundary}` }, body });
      },
    },
    outils_google: {
      description: "Lister tous les outils Google Workspace disponibles (nom, description). À appeler avant executer_google si tu ne connais pas le nom exact ou les paramètres.",
      input: z.object({}),
      run: async () => googleToolCatalog,
    },
    executer_google: {
      description: `Exécuter réellement une tâche Google (Gmail, Agenda, Drive, Docs, Sheets, Slides, Forms, Tâches, Contacts, Blogger) avec la connexion Google partagée de l'utilisateur. input = { outil, parametres }. Outils : ${googleToolCatalog.map((t) => t.name).join(", ")}.`,
      input: z.object({ outil: z.string().min(1).describe("Nom exact de l’outil Google à exécuter."), parametres: z.record(z.string(), z.json()).optional().describe("Arguments validés par le schéma strict de l’outil choisi ; absent : objet vide.") }).strict(),
      run: async ({ db, userId }, i) => {
        const { data: conn } = await db.from("gmail_connection_status").select("google_email").eq("user_id", userId).maybeSingle();
        if (!conn) return "Aucun compte Google connecté. Demande à l'utilisateur d'aller dans Paramètres → Connexion Google.";
        const { data: settings } = await db.from("user_settings").select("timezone,email_greeting,email_signature,email_tone").eq("user_id", userId).maybeSingle();
        const tools = buildAllTools(userId, "voice", {
          timezone: settings?.timezone ?? "Indian/Reunion",
          emailGreeting: settings?.email_greeting,
          emailSignature: settings?.email_signature,
          emailTone: settings?.email_tone,
          taskId: crypto.randomUUID(),
        }) as unknown as Record<string, { inputSchema?: z.ZodTypeAny; execute?: (args: unknown, opts: unknown) => Promise<unknown> }>;
        const t = tools[i.outil];
        if (!t?.execute) return { error: `Outil inconnu « ${i.outil} ». Outils : ${Object.keys(tools).join(", ")}` };
        const parsed = t.inputSchema && "safeParse" in t.inputSchema ? t.inputSchema.safeParse(i.parametres ?? {}) : { success: true as const, data: i.parametres ?? {} };
        if (!parsed.success) return { error: `Paramètres invalides : ${parsed.error.message}` };
        return t.execute(parsed.data, { toolCallId: crypto.randomUUID(), messages: [] });
      },
    },
  },
  lab: {
    lire_donnees: {
      description: "Lire les idées et l'activité récentes de l'utilisateur.",
      input: z.object({}),
      run: async ({ db, userId }) => {
        const [ideas, activity] = await Promise.all([
          db.from("ideas").select("id,title,description,created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(50),
          db.from("lab_activity").select("kind,app_key,seconds_saved,created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(100),
        ]);
        if (ideas.error || activity.error) throw new Error("Lecture impossible");
        return { ideas: ideas.data, activity: activity.data };
      },
    },
    creer_idee: {
      description: "Enregistrer une nouvelle idée dans le laboratoire.",
      input: z.object({ title: z.string().trim().min(1).max(150).describe("Titre de l’idée du laboratoire."), description: z.string().trim().min(1).max(5000).describe("Contenu détaillé de cette idée.") }).strict(),
      run: async ({ db, userId }, i) => {
        const { data, error } = await db.from("ideas").insert({ user_id: userId, title: String(i.title).slice(0, 150), description: String(i.description).slice(0, 5000) }).select("id,title").single();
        if (error) throw new Error(error.message);
        return data;
      },
    },
  },
  memotrack: {
    importer_audio_skycloud: {
      description: "Importer un fichier audio SKY CLOUD dans MemoTrack : transcription réelle puis génération complète du mémo (résumé, décisions, actions, scores). file_id accepte l'identifiant du fichier OU son nom.",
      input: z.object({ file_id: z.string().trim().min(1).describe("Identifiant ou nom du fichier audio SKY CLOUD à transcrire.") }).strict(),
      run: async ({ db, userId }, i) => {
        const ref = i.file_id.trim();
        const cols = "id,name,mime_type,size,storage_path,encrypted";
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ref);
        const base = () => db.from("skycloud_files").select(cols).eq("user_id", userId).is("deleted_at", null);
        let { data: f, error } = isUuid
          ? await base().eq("id", ref).maybeSingle()
          : await base().ilike("name", ref.replace(/[%_]/g, "\\$&")).order("created_at", { ascending: false }).limit(1).maybeSingle();
        if (!error && !f && !isUuid) {
          const name = ref.replace(/[%_\\]/g, "").replace(/\s+/g, "%");
          ({ data: f, error } = await base().ilike("name", `%${name}%`).order("created_at", { ascending: false }).limit(1).maybeSingle());
        }
        if (error) throw new Error(error.message);
        if (!f) throw new Error("Fichier SKY CLOUD introuvable.");
        if (f.encrypted) throw new Error(`« ${f.name} » est chiffré de bout en bout : l'agent ne peut pas le lire. Dans SKY CLOUD, utilisez « Rendre lisible par les agents » sur ce fichier, ou rendez son dossier compatible Agents & IA.`);
        const { MAX_AUDIO_BYTES, transcribeAudio, analyzeTranscript, toRow } = await import("./analyze.server");
        if (f.size > MAX_AUDIO_BYTES) throw new Error("Fichier audio trop volumineux (max 14 Mo).");
        const { data: blob, error: de } = await db.storage.from("skycloud-files").download(f.storage_path);
        if (de || !blob) throw new Error("Téléchargement du fichier impossible.");
        const key = process.env.LOVABLE_API_KEY;
        if (!key) throw new Error("LOVABLE_API_KEY manquant");
        const transcript = await transcribeAudio(new File([blob], f.name, { type: f.mime_type || "audio/mpeg" }), key);
        const { resolveAppAiModel } = await import("./ai-models.server");
        const memo = await analyzeTranscript(transcript, key, await resolveAppAiModel(db, userId, "memotrack"));
        const { data, error: ie } = await db.from("calendsky_meetings").insert(toRow(memo, transcript, userId)).select("id,title,summary").single();
        if (ie) throw new Error(ie.message);
        return { ...data, open: `/memotrack` };
      },
    },
    creer_memo: {
      description: "Enregistrer un mémo MemoTrack à partir du contenu réellement lu dans une pièce jointe (PDF, PNG ou MP3). Fournir le contenu extrait, résumé, décisions et actions sans inventer de scores.",
      input: z.object({
        title: z.string().trim().min(1).max(160).describe("Titre du mémo à enregistrer."),
        transcript: z.string().min(1).describe("Transcription réelle du contenu fourni."),
        summary: z.string().min(1).describe("Résumé fidèle de cette transcription."),
        decisions: z.array(z.string().min(1)).describe("Décisions réellement prises ; liste vide si aucune."),
        actions: z.array(z.object({ task: z.string().min(1).describe("Action décidée lors de la réunion."), owner: z.string().optional().describe("Responsable cité ; absent : non affecté."), deadline: z.string().optional().describe("Échéance citée ; absent : non définie.") }).strict()).describe("Actions réellement décidées ; liste vide si aucune."),
      }).strict(),
      run: async ({ db, userId }, i) => {
        const { data, error } = await db.from("calendsky_meetings").insert({ user_id: userId, title: i.title.slice(0, 160), transcript: i.transcript, summary: i.summary, decisions: i.decisions, actions: i.actions }).select("id,title,summary").single();
        if (error) throw new Error(error.message);
        return data;
      },
    },
    lister_reunions: {
      description: "Lister les mémos de réunion récents avec résumé et scores.",
      input: z.object({}),
      run: async ({ db, userId }) => {
        const { data, error } = await db.from("calendsky_meetings").select("id,title,meeting_date,summary,score_global,sentiment,category").eq("user_id", userId).order("meeting_date", { ascending: false }).limit(20);
        if (error) throw new Error(error.message);
        return data;
      },
    },
    detail_reunion: {
      description: "Obtenir décisions, actions, risques et prochaines étapes d'une réunion (par id).",
      input: z.object({ id: z.string().uuid().describe("Identifiant du mémo accessible à lire.") }).strict(),
      run: async ({ db, userId }, i) => {
        const { data, error } = await db.from("calendsky_meetings").select("title,meeting_date,summary,decisions,actions,risks,next_steps,participants").eq("user_id", userId).eq("id", i.id).maybeSingle();
        if (error) throw new Error(error.message);
        return data ?? "Réunion introuvable";
      },
    },
  },
  angelo: {
    joindre_fichier: {
      description: "Joindre le fichier original fourni à Aura à une facture Odoo existante. attachment_index = index du fichier, odoo_id = id de facture vérifié.",
      input: z.object({ attachment_index: z.number().int().min(0).describe("Index de la pièce jointe à enregistrer."), odoo_id: z.number().int().positive().describe("Identifiant de votre facture Odoo synchronisée.") }).strict(),
      run: async ({ db, userId, attachments }, i) => {
        const file = attachments?.[i.attachment_index];
        if (!file) throw new Error("Pièce jointe introuvable.");
        const { data: invoice, error: invoiceError } = await db.from("angelo_invoices_cache").select("odoo_id").eq("user_id", userId).eq("odoo_id", i.odoo_id).maybeSingle();
        if (invoiceError || !invoice) throw new Error("Facture inaccessible : synchronisez vos factures avant de joindre ce fichier.");
        const engine = await import("@/angelo/lib/angelo-engine.server");
        const { odooAuthenticate, odooExecute } = await import("./odoo.server");
        const creds = await engine.loadConnection(db, userId);
        const uid = await odooAuthenticate(creds);
        return odooExecute(creds, uid, "ir.attachment", "create", [{ name: file.name, datas: file.data, mimetype: file.mime, res_model: "account.move", res_id: i.odoo_id }]);
      },
    },
    lister_impayes: {
      description: "Lister les factures impayées en cache (montant, client, échéance, relances).",
      input: z.object({}),
      run: async ({ db }) => {
        const { data, error } = await db.from("angelo_invoices_cache").select("odoo_id,name,partner_name,amount_residual,currency,due_date,reminder_count,partner_email").gt("amount_residual", 0).order("due_date").limit(50);
        if (error) throw new Error(error.message);
        return data;
      },
    },
    synchroniser: {
      description: "Synchroniser les factures depuis Odoo.",
      input: z.object({}),
      run: async ({ db, userId }) => (await import("@/angelo/lib/angelo-engine.server")).syncInvoices(db, userId),
    },
    lancer_analyse: {
      description: "Lancer l'analyse complète : synchronisation puis relances automatiques selon les règles.",
      input: z.object({ confirmed: z.boolean().describe("Autorisation explicite de lancer les relances réelles.") }).strict(),
      run: async ({ db, userId }, i) => {
        if (!i.confirmed) return "Demande d'abord une confirmation orale explicite.";
        return (await import("@/angelo/lib/angelo-engine.server")).runAnalysis(db, userId, "manual");
      },
    },
    envoyer_relance: {
      description: "Envoyer une relance email pour une facture (odoo_id).",
      input: z.object({ odoo_id: z.number().int().positive().describe("Identifiant de votre facture synchronisée à relancer."), confirmed: z.boolean().describe("Autorisation explicite d’envoyer cette relance.") }).strict(),
      run: async ({ db, userId }, i) => {
        if (!i.confirmed) return "Demande d'abord une confirmation orale explicite.";
        const engine = await import("@/angelo/lib/angelo-engine.server");
        const { odooAuthenticate } = await import("./odoo.server");
        const creds = await engine.loadConnection(db, userId);
        const uid = await odooAuthenticate(creds);
        const [{ data: settings }, { data: rules }, { data: invoice }] = await Promise.all([
          db.from("angelo_settings").select("*").eq("user_id", userId).maybeSingle(),
          db.from("angelo_reminder_rules").select("*").eq("user_id", userId).order("days_overdue"),
          db.from("angelo_invoices_cache").select("*").eq("user_id", userId).eq("odoo_id", i.odoo_id).maybeSingle(),
        ]);
        if (!settings) throw new Error("Paramètres introuvables.");
        if (!invoice) throw new Error("Facture introuvable. Lancez une synchronisation.");
        if (!invoice.partner_email) throw new Error("Ce client n'a pas d'email.");
        const overdue = Math.max(1, engine.daysOverdue(invoice.due_date));
        const rule = engine.pickRule(rules ?? [], overdue) ?? (rules ?? [])[0] ?? { level: 1, firmness: "courtois", instructions: "" };
        const sent = await engine.sendReminderForInvoice(db, userId, creds, uid, settings, rule, invoice, overdue);
        return { ok: true, subject: sent.subject };
      },
    },
  },
  skyachat: {
    ouvrir_skyachat: {
      description: "Ouvrir SkyAchat (achats fournisseurs : devis, commandes, réceptions, factures).",
      input: z.object({}),
      run: async () => ({ open: "/skyachat/dashboard" }),
    },
    lire_achats: {
      description: "Lire les derniers documents d'achat SkyAchat (devis, bons de commande, réceptions, factures, avoirs) de l'utilisateur.",
      input: z.object({ type: z.enum(["quote", "order", "delivery", "invoice", "credit_note"]).optional() }),
      run: async ({ db, userId }, i) => {
        let q = db.from("sa_documents").select("id,type,status,number,title,total_ttc,issue_date,due_date,contact").eq("user_id", userId).order("created_at", { ascending: false }).limit(30);
        if (i.type) q = q.eq("type", i.type);
        const { data, error } = await q;
        if (error) throw new Error("Lecture des achats impossible.");
        return { documents: data, open: "/skyachat/dashboard" };
      },
    },
  },
  skyfacturation: {
    ouvrir_skyfacturation: {
      description: "Ouvrir Sky Facturation (registre des transmissions Odoo / Peppol).",
      input: z.object({}),
      run: async () => ({ open: "/skyfacturation" }),
    },
    ouvrir_reception_peppol: {
      description: "Ouvrir la réception des factures fournisseurs Peppol de Sky Facturation.",
      input: z.object({}),
      run: async () => ({ open: "/skyfacturation/reception" }),
    },
  },
  ...Object.fromEntries(Object.entries(skyActions).map(([app, actions]) => [app, hardenLabActions(app, actions)])),
  ...moreActions,
};

// Inline actions retain their names and defaults, but never bypass replay protection.
for (const app of ["lab", "memotrack", "angelo", "ocktavus", "smartteams", "skyachat", "skyfacturation"]) {
  for (const [name, def] of Object.entries(appActions[app] ?? {})) {
    const input = strictToolInput(def.input);
    appActions[app][name] = { ...def, input, run: async (ctx, raw) => {
      const parsed = input.parse(raw);
      const scoped = { ...ctx, db: scopedClient(ctx.db, ctx.userId) };
      if (readOnlyTool(name) || name === "outils_google" || name === "executer_google" || name === "creer_mission_smartteams" || parsed.confirmed === false) return def.run(scoped, parsed);
      const file = typeof parsed.attachment_index === "number" ? ctx.attachments?.[parsed.attachment_index] : undefined;
      const fingerprint = file ? { args: parsed, attachment: { name: file.name, mime: file.mime, data: file.data } } : parsed;
      return executeToolOnce(ctx.userId, `${app}__${name}`, fingerprint, () => def.run(scoped, parsed));
    } };
  }
}

// Merge by app so workflow actions supplement, rather than replace, existing reads.
// Lots 3-4 (commerce, lab operations, workflows): strict inputs and once-only writes.
const nativeGuards = new Set(["queueflow__appeler_suivant", "queueflow__modifier_file"]);
for (const [app, actions] of Object.entries(hardenToolGroup(workflowActions))) {
  appActions[app] = { ...appActions[app], ...actions };
}
appActions["tep"] = { ...appActions["tep"], ...hardenLabActions("tep", tepActions) };
for (const group of [hardenToolGroup(labOperations, nativeGuards), supportActions, hardenToolGroup(commerceActions), bridgeActions, crossActions]) {
  for (const [app, actions] of Object.entries(group)) {
    appActions[app] = { ...appActions[app], ...actions };
  }
}

const catalog = [
  { key: "lab", name: "Laboratoire IDEALAB", description: "Idées et activité de l'utilisateur." },
  ...applications,
  { key: "sendy", name: "SENDYME (Sendy)", description: "Messagerie native /sendy : envoyer et lire des e-mails." },
  { key: "skytask", name: "SKY TASK", description: "Tâches et notes /skytask." },
  { key: "calendsky", name: "CALENDSKY", description: "Planning et rendez-vous /calendsky/planning." },
  { key: "skydoc", name: "SKYDOC", description: "Documents texte /skydoc/dashboard." },
  { key: "skytab", name: "SKYTAB", description: "Tableurs /skytab/dashboard." },
  { key: "skycloud", name: "SKY CLOUD", description: "Fichiers et dossiers /sky/cloud." },
  { key: "planification", name: "Planification & Post-it", description: "Tableaux de post-it par jour /tep/planification." },
];

/** Short description of every app and its actions, injected into the assistant prompts. */
export function appsSummary() {
  return catalog
    .map((a) => {
      const actions = Object.entries(appActions[a.key] ?? {}).map(([n, x]) => `${n} (${x.description})`).join("; ");
      return `- ${a.name} [${a.key}] : ${a.description} Actions : ${actions || "aucune action disponible pour l'instant"}.`;
    })
    .join("\n");
}

/** Run one registered lab action (used by Aura). */
/** Tolerant inputs for every Lab action: empty/null optional fields are dropped and invalid dates
 * (keys ending in _at / date) become absent, so defaults apply instead of a database error. */
export function sanitizeActionInput(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (v === null || v === undefined) continue;
    if (typeof v === "string") {
      const t = v.trim();
      if (!t || /^(null|undefined|none|n\/a)$/i.test(t)) continue;
      if (/(_at|date)$/i.test(k) && Number.isNaN(Date.parse(t))) continue;
    }
    out[k] = v;
  }
  return out;
}

export async function runAppAction(ctx: Ctx, app: string, action: string, input: unknown) {
  const def = appActions[app]?.[action];
  if (!def) return { error: `Action inconnue. Disponibles :\n${appsSummary()}` };
  const strictCrossApp = bridgeActions[app]?.[action] || crossActions[app]?.[action];
  const parsed = def.input.safeParse(strictCrossApp ? input : sanitizeActionInput(input));
  if (!parsed.success) return { error: `Paramètres invalides : ${parsed.error.message}` };
  try {
    return await def.run(ctx, parsed.data);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Échec de l'action" };
  }
}

/* Automations run from cron without a user session: scope the admin client to one user so
 * registry reads/updates/deletes only touch that user's rows (every registry table has user_id). */
export function scopedClient(admin: Ctx["db"], userId: string): Ctx["db"] {
  return new Proxy(admin, {
    get(target, prop, recv) {
      if (prop === ACTION_BASE_CLIENT) return Reflect.get(target, ACTION_BASE_CLIENT) ?? target;
      if (prop !== "from") return Reflect.get(target, prop, recv);
      return (table: string) => {
        const qb = target.from(table);
        return new Proxy(qb, {
          get(b, p, r) {
            const v = Reflect.get(b, p, r);
            if (typeof v !== "function") return v;
            if (p === "select" || p === "update" || p === "delete") return (...a: unknown[]) => (v as any).apply(b, a).eq("user_id", userId);
            return v.bind(b);
          },
        });
      };
    },
  });
}

/* Smart Teams agents: expose the same registry actions as AI tools, limited to the apps the user enabled. */
function zodToJson(s: z.ZodTypeAny): Record<string, unknown> {
  const d = s.description ? { description: s.description } : {};
  if (s instanceof z.ZodOptional || s instanceof z.ZodNullable || s instanceof z.ZodDefault) return { ...zodToJson((s._def as any).innerType), ...d };
  // New strict actions retain constraints, JSON bodies and dictionary schemas in agent tools.
  if (s instanceof z.ZodObject && s._def.catchall instanceof z.ZodNever) return z.toJSONSchema(s, { unrepresentable: 'any' }) as Record<string, unknown>;
  if (s instanceof z.ZodString) return { type: "string", ...d };
  if (s instanceof z.ZodNumber) return { type: "number", ...d };
  if (s instanceof z.ZodBoolean) return { type: "boolean", ...d };
  if (s instanceof z.ZodEnum) return { type: "string", enum: s.options, ...d };
  if (s instanceof z.ZodArray) return { type: "array", items: zodToJson(s.element as z.ZodTypeAny), ...d };
  if (s instanceof z.ZodObject) {
    const shape = s.shape as Record<string, z.ZodTypeAny>;
    const required = Object.entries(shape).filter(([, v]) => !v.isOptional()).map(([k]) => k);
    return { type: "object", properties: Object.fromEntries(Object.entries(shape).map(([k, v]) => [k, zodToJson(v)])), required, ...d };
  }
  return { ...d };
}

/** Lab apps usable as MyMackenzy automation services (every registry app except voice-only ones). */
export const LAB_AUTOMATION_APPS = Object.keys(appActions).filter((k) => k !== "ocktavus");

export function buildLabAgentTools(appKeys: string[]) {
  return appKeys.flatMap((app) =>
    Object.entries(appActions[app] ?? {}).map(([action, def]) => ({
      name: `${app}__${action}`.slice(0, 64),
      app,
      action,
      description: `[${app}] ${def.description}`,
      parameters: zodToJson(def.input),
    })),
  );
}
