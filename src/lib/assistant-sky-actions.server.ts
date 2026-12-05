import { z } from "zod";
import type { Action } from "./assistant-apps.server";
import { toDocHtml } from "./markdown-to-html";

/* Aura actions for the native SKY suite, Sendy mail and the Planification boards.
 * Each action returns `open` so the matching page is shown to the user. */
const like = (s: string) => `%${s.replace(/[%_,()]/g, " ").trim()}%`;
const strip = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const ok = <T extends object>(data: T, open: string) => ({ ...data, open });
/* Lab tool rules (Cahier des Charges): strict schemas, bounded and described fields for the AI. */
const txt = (d: string, max = 200) => z.string().trim().min(1).max(max).describe(d);
const optTxt = (d: string, max = 200) => z.string().trim().max(max).optional().describe(d);
const uuid = (d: string) => z.string().uuid().describe(d);
const isoDate = (d: string) => z.string().refine((v) => !Number.isNaN(Date.parse(v)), "Date ISO 8601 invalide").describe(d);
const day = (d: string) => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format AAAA-MM-JJ attendu").describe(d);

async function findByTitle(db: Parameters<Action["run"]>[0]["db"], table: string, col: string, q: string, cols: string) {
  const { data, error } = await db.from(table).select(cols).ilike(col, like(q)).limit(5);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as Record<string, string>[];
  if (!rows.length) throw new Error(`Aucun élément « ${q} » trouvé.`);
  const exact = rows.find((r) => r[col]?.toLowerCase() === q.toLowerCase());
  if (!exact && rows.length > 1) throw new Error(`Plusieurs correspondances : ${rows.map((r) => r[col]).join(", ")}. Précise.`);
  return exact ?? rows[0]!;
}

/* Find (or create) a SKY CLOUD folder by id or name; defaults to "Pièces jointes reçues". */
async function resolveCloudFolder(db: Parameters<Action["run"]>[0]["db"], userId: string, folderId?: string, folderName?: string) {
  if (folderId) {
    const { data } = await db.from("skycloud_folders").select("id,name").eq("id", folderId).maybeSingle();
    if (data) return data as { id: string; name: string };
  }
  const name = (folderName?.trim() || "Pièces jointes reçues").slice(0, 120);
  const { data: found } = await db.from("skycloud_folders").select("id,name").ilike("name", name.replace(/[%_]/g, "\\$&")).limit(1).maybeSingle();
  if (found) return found as { id: string; name: string };
  const { data, error } = await db.from("skycloud_folders").insert({ user_id: userId, name }).select("id,name").single();
  if (error) throw new Error(error.message);
  return data as { id: string; name: string };
}

/* Store bytes in SKY CLOUD, skipping a file with the same name and size already in the folder. */
async function saveToCloud(db: Parameters<Action["run"]>[0]["db"], userId: string, folderId: string, name: string, bytes: Blob, mime: string, source?: Record<string, unknown>) {
  const { data: dup } = await db.from("skycloud_files").select("id").eq("folder_id", folderId).eq("name", name).eq("size", bytes.size).is("deleted_at", null).limit(1).maybeSingle();
  if (dup) return { name, statut: "deja_present", id: (dup as { id: string }).id };
  const path = `${userId}/${crypto.randomUUID()}-${name.replace(/[^\w.\-]+/g, "_")}`;
  const up = await db.storage.from("skycloud-files").upload(path, bytes, { contentType: mime || "application/octet-stream" });
  if (up.error) throw new Error(`Envoi vers SKY CLOUD impossible : ${up.error.message}`);
  const row = { user_id: userId, name, storage_path: path, size: bytes.size, mime_type: mime || "application/octet-stream", folder_id: folderId, encrypted: false };
  // Provenance lives on the file itself (source column); falls back if the column is not created yet.
  let { data, error } = await db.from("skycloud_files").insert(source ? ({ ...row, source } as typeof row) : row).select("id").single();
  if (error && source && /source/.test(error.message)) ({ data, error } = await db.from("skycloud_files").insert(row).select("id").single());
  if (error) { await db.storage.from("skycloud-files").remove([path]); throw new Error(error.message); }
  return { name, statut: "enregistre", id: (data as { id: string }).id };
}

export const skyActions: Record<string, Record<string, Action>> = {
  sendy: {
    envoyer_email_sendy: {
      description: "Envoyer réellement un e-mail depuis l'adresse Sendy de l'utilisateur. to (virgules si plusieurs), subject, text, cc facultatif.",
      input: z.object({ to: txt("Destinataire(s), adresses e-mail séparées par des virgules", 1000), subject: txt("Objet de l'e-mail", 300), text: txt("Corps du message en texte brut", 50000), cc: optTxt("Copie(s), adresses séparées par des virgules", 1000) }).strict(),
      run: async ({ db, userId }, i) => {
        const { sendSendyMail } = await import("@/sendy/lib/sendy.server");
        const r = await sendSendyMail(db, userId, i);
        if (!r.ok) return { error: r.error, open: "/sendy" };
        return ok({ envoye: true, to: i.to }, "/sendy");
      },
    },
    lister_emails: {
      description: "Lister/rechercher les e-mails Sendy. folder = inbox | sent | ... (facultatif), recherche = texte facultatif, non_lus = true pour les non lus.",
      input: z.object({ folder: optTxt("Dossier Sendy : inbox, sent…", 40), recherche: optTxt("Texte cherché dans l'objet, l'expéditeur ou le corps"), non_lus: z.boolean().default(false).describe("true pour ne lister que les non lus") }).strict(),
      run: async ({ db }, i) => {
        let q = db.from("sendy_mail_messages").select("id,folder,from_address,from_name,to_addresses,subject,is_read,created_at").order("created_at", { ascending: false }).limit(20);
        if (i.folder) q = q.eq("folder", i.folder);
        if (i.non_lus) q = q.eq("is_read", false);
        if (i.recherche) { const s = like(i.recherche); q = q.or(`subject.ilike.${s},from_address.ilike.${s},body_text.ilike.${s}`); }
        const { data, error } = await q;
        if (error) throw new Error(error.message);
        return ok({ emails: data }, "/sendy");
      },
    },
    lire_email: {
      description: "Lire le contenu complet d'un e-mail Sendy par id.",
      input: z.object({ id: uuid("Identifiant de l'e-mail Sendy (donné par lister_emails)") }).strict(),
      run: async ({ db }, i) => {
        const { data, error } = await db.from("sendy_mail_messages").select("from_address,from_name,to_addresses,subject,body_text,body_html,created_at").eq("id", i.id).maybeSingle();
        if (error) throw new Error(error.message);
        if (!data) return { error: "E-mail introuvable" };
        return ok({ ...data, body_text: (data.body_text || strip(data.body_html || "")).slice(0, 4000), body_html: undefined }, "/sendy");
      },
    },
    transferer_vers_skycloud: {
      description: "Copier les pièces jointes des e-mails Sendy dans SKY CLOUD (sans doublon). email_id facultatif (sinon e-mails récents avec pièces jointes), depuis_heures facultatif (défaut 24), folder_name ou folder_id facultatif (défaut « Pièces jointes reçues », créé si absent). La traçabilité (expéditeur, objet, date, id du message) est enregistrée automatiquement sur chaque fichier : ne crée JAMAIS de fichier de trace séparé.",
      input: z.object({ email_id: uuid("E-mail Sendy dont copier les pièces jointes (sinon : e-mails récents)").optional(), depuis_heures: z.number().int().min(1).max(720).default(24).describe("Ancienneté maximale des pièces jointes, en heures"), folder_name: optTxt("Nom du dossier SKY CLOUD de destination (créé si absent)", 120), folder_id: uuid("Identifiant du dossier SKY CLOUD de destination").optional() }).strict(),
      run: async ({ db, userId }, i) => {
        let q = db.from("sendy_mail_attachments").select("id,filename,content_type,storage_path,message_id,created_at,sendy_mail_messages(from_address,from_name,subject,created_at)").order("created_at", { ascending: false }).limit(30);
        if (i.email_id) q = q.eq("message_id", i.email_id);
        else q = q.gte("created_at", new Date(Date.now() - (i.depuis_heures ?? 24) * 3_600_000).toISOString());
        const { data: atts, error } = await q;
        if (error) throw new Error(error.message);
        type Msg = { from_address: string | null; from_name: string | null; subject: string | null; created_at: string | null };
        const list = (atts ?? []) as unknown as { filename: string; content_type: string | null; storage_path: string; message_id: string; sendy_mail_messages: Msg | Msg[] | null }[];
        if (!list.length) return ok({ transferes: 0, message: "Aucune pièce jointe à transférer." }, "/sky/cloud");
        const folder = await resolveCloudFolder(db, userId, i.folder_id, i.folder_name);
        const fichiers = [];
        for (const a of list) {
          try {
            const { data: blob, error: de } = await db.storage.from("sendy-attachments").download(a.storage_path);
            if (de || !blob) throw new Error("téléchargement impossible");
            const m = Array.isArray(a.sendy_mail_messages) ? a.sendy_mail_messages[0] : a.sendy_mail_messages;
            const source = { app: "sendy", message_id: a.message_id, from_name: m?.from_name ?? null, from_address: m?.from_address ?? null, subject: m?.subject ?? null, received_at: m?.created_at ?? null, transferred_at: new Date().toISOString() };
            fichiers.push(await saveToCloud(db, userId, folder.id, a.filename, blob, a.content_type || blob.type, source));
          } catch (e) { fichiers.push({ name: a.filename, statut: "erreur", erreur: e instanceof Error ? e.message : String(e) }); }
        }
        return ok({ dossier: folder.name, transferes: fichiers.filter((f) => f.statut === "enregistre").length, fichiers }, "/sky/cloud");
      },
    },
  },
  skytask: {
    lister_taches: {
      description: "Lister les tâches SKY TASK. statut = todo | done (facultatif), recherche facultative.",
      input: z.object({ statut: z.enum(["todo", "done"]).optional().describe("todo = à faire, done = terminées"), recherche: optTxt("Texte cherché dans le titre ou la description") }).strict(),
      run: async ({ db }, i) => {
        let q = db.from("skytask_tasks").select("id,title,description,status,priority,due_at").order("due_at", { ascending: true, nullsFirst: false }).limit(40);
        if (i.statut) q = i.statut === "done" ? q.eq("status", "done") : q.neq("status", "done");
        if (i.recherche) { const s = like(i.recherche); q = q.or(`title.ilike.${s},description.ilike.${s}`); }
        const { data, error } = await q;
        if (error) throw new Error(error.message);
        return ok({ taches: data }, "/skytask");
      },
    },
    creer_tache: {
      description: "Créer une tâche SKY TASK. priority = low | medium | high, due_at ISO 8601 avec fuseau (facultatif).",
      input: z.object({ title: txt("Titre de la tâche"), description: optTxt("Détail de la tâche", 5000), priority: z.enum(["low", "medium", "high"]).default("medium").describe("Priorité"), due_at: isoDate("Échéance ISO 8601 avec fuseau").optional() }).strict(),
      run: async ({ db, userId }, i) => {
        const { data, error } = await db.from("skytask_tasks").insert({ user_id: userId, title: i.title.slice(0, 200), description: i.description ?? null, priority: i.priority ?? "medium", due_at: i.due_at ?? null }).select("id,title,due_at").single();
        if (error) throw new Error(error.message);
        return ok(data, "/skytask");
      },
    },
    terminer_tache: {
      description: "Marquer une tâche SKY TASK comme terminée (titre exact ou partiel).",
      input: z.object({ title: txt("Titre exact ou partiel de la tâche à terminer") }).strict(),
      run: async ({ db }, i) => {
        const row = await findByTitle(db, "skytask_tasks", "title", i.title, "id,title");
        const { error } = await db.from("skytask_tasks").update({ status: "done", completed_at: new Date().toISOString() }).eq("id", row.id);
        if (error) throw new Error(error.message);
        return ok({ terminee: row.title }, "/skytask");
      },
    },
    creer_note: {
      description: "Créer une note SKY TASK.",
      input: z.object({ title: txt("Titre de la note"), content: txt("Contenu de la note", 50000) }).strict(),
      run: async ({ db, userId }, i) => {
        const { data, error } = await db.from("skytask_notes").insert({ user_id: userId, title: i.title.slice(0, 200), content: i.content }).select("id,title").single();
        if (error) throw new Error(error.message);
        return ok(data, "/skytask");
      },
    },
  },
  calendsky: {
    lire_planning: {
      description: "Lire les rendez-vous CALENDSKY entre from et to (ISO 8601, facultatifs : par défaut les 7 prochains jours).",
      input: z.object({ from: isoDate("Début de la période ISO 8601 (défaut : maintenant)").optional(), to: isoDate("Fin de la période ISO 8601 (défaut : dans 7 jours)").optional() }).strict(),
      run: async ({ db }, i) => {
        const from = i.from ?? new Date().toISOString();
        const to = i.to ?? new Date(Date.now() + 7 * 864e5).toISOString();
        const { data, error } = await db.from("calendsky_appointments").select("id,title,start_at,end_at,client,location,status,notes").gte("start_at", from).lte("start_at", to).order("start_at").limit(50);
        if (error) throw new Error(error.message);
        return ok({ rendez_vous: data }, "/calendsky/planning");
      },
    },
    creer_rdv: {
      description: "Créer un rendez-vous CALENDSKY. start_at et end_at en ISO 8601 avec fuseau.",
      input: z.object({ title: txt("Titre du rendez-vous"), start_at: isoDate("Début ISO 8601 avec fuseau"), end_at: isoDate("Fin ISO 8601 avec fuseau"), client: optTxt("Nom du client"), location: optTxt("Lieu", 300), notes: optTxt("Notes", 5000) }).strict(),
      run: async ({ db, userId }, i) => {
        const { data, error } = await db.from("calendsky_appointments").insert({ user_id: userId, title: i.title.slice(0, 200), start_at: i.start_at, end_at: i.end_at, client: i.client ?? null, location: i.location ?? null, notes: i.notes ?? null }).select("id,title,start_at").single();
        if (error) throw new Error(error.message);
        return ok(data, "/calendsky/planning");
      },
    },
    annuler_rdv: {
      description: "Annuler un rendez-vous CALENDSKY (par titre).",
      input: z.object({ title: txt("Titre exact ou partiel du rendez-vous à annuler") }).strict(),
      run: async ({ db }, i) => {
        const row = await findByTitle(db, "calendsky_appointments", "title", i.title, "id,title");
        const { error } = await db.from("calendsky_appointments").update({ status: "annule" }).eq("id", row.id);
        if (error) throw new Error(error.message);
        return ok({ annule: row.title }, "/calendsky/planning");
      },
    },
  },
  skydoc: {
    lister_documents: {
      description: "Lister/rechercher les documents SKYDOC (recherche facultative).",
      input: z.object({ recherche: optTxt("Texte cherché dans le titre ou le contenu") }).strict(),
      run: async ({ db }, i) => {
        let q = db.from("skydoc_documents").select("id,title,status,updated_at").order("updated_at", { ascending: false }).limit(30);
        if (i.recherche) { const s = like(i.recherche); q = q.or(`title.ilike.${s},content.ilike.${s}`); }
        const { data, error } = await q;
        if (error) throw new Error(error.message);
        return ok({ documents: data }, "/skydoc/dashboard");
      },
    },
    lire_document: {
      description: "Lire le contenu d'un document SKYDOC (par titre).",
      input: z.object({ title: txt("Titre exact ou partiel du document") }).strict(),
      run: async ({ db }, i) => {
        const row = await findByTitle(db, "skydoc_documents", "title", i.title, "id,title,content");
        return ok({ title: row.title, contenu: strip(row.content || "").slice(0, 5000) }, `/skydoc/doc/${row.id}`);
      },
    },
    creer_document: {
      description: "Créer un document SKYDOC mis en page. content = HTML sémantique (h1, h2, h3, p, ul/ol, <table class=\"doc-table\">) ou Markdown (converti automatiquement). Blocs disponibles : <header class=\"doc-hero\"><h1>…</h1><p class=\"doc-sub\">…</p></header>, <div class=\"doc-grid\"> (colonnes) contenant <section class=\"doc-card\"><h2>…</h2><p>…</p></section> (ajoute doc-accent pour mettre en avant), <div class=\"doc-stats\"><div class=\"doc-stat\"><strong>42%</strong><span>Libellé</span></div></div>, <ul class=\"doc-checks\">, <ol class=\"doc-steps\"><li><b>Étape</b><small>Mois 1</small></li></ol>, <div class=\"doc-kpis\"><div class=\"doc-kpi\"><small>…</small><strong>…</strong><span>…</span></div></div>, <blockquote class=\"doc-callout\">, <mark>. Respecte la mise en page demandée par l'utilisateur.",
      input: z.object({ title: txt("Titre du document"), content: txt("Contenu HTML sémantique ou Markdown", 200000) }).strict(),
      run: async ({ db, userId }, i) => {
        const { data, error } = await db.from("skydoc_documents").insert({ user_id: userId, title: i.title.slice(0, 200), content: toDocHtml(i.content) }).select("id,title").single();
        if (error) throw new Error(error.message);
        return ok(data, `/skydoc/doc/${data.id}`);
      },
    },
    completer_document: {
      description: "Ajouter du contenu à la fin d'un document SKYDOC existant (par titre). Guide de style SkyDoc : tableaux <table class=\"doc-table\">, encadrés <blockquote class=\"doc-callout\">, cartes <section class=\"doc-card\">, étapes <ol class=\"doc-steps\">, listes cochées <ul class=\"doc-checks\">, en-tête <header class=\"doc-hero\">, chiffres clés <div class=\"doc-stats\">. Le Markdown (#, **, |---|) est converti automatiquement.",
      input: z.object({ title: txt("Titre exact ou partiel du document à compléter"), content: txt("Contenu HTML ou Markdown ajouté à la fin", 200000) }).strict(),
      run: async ({ db }, i) => {
        const row = await findByTitle(db, "skydoc_documents", "title", i.title, "id,title,content");
        const { error } = await db.from("skydoc_documents").update({ content: `${toDocHtml(row.content || "")}${toDocHtml(i.content).startsWith("<") ? toDocHtml(i.content) : `<p>${i.content}</p>`}`, updated_at: new Date().toISOString() }).eq("id", row.id);
        if (error) throw new Error(error.message);
        return ok({ complete: row.title }, `/skydoc/doc/${row.id}`);
      },
    },
    modifier_document: {
      description: "Remplacer le contenu d'un document SKYDOC existant (par titre) et/ou le renommer (new_title). Guide de style SkyDoc : tableaux <table class=\"doc-table\">, encadrés <blockquote class=\"doc-callout\">, cartes <section class=\"doc-card\">, étapes <ol class=\"doc-steps\">, listes cochées <ul class=\"doc-checks\">, en-tête <header class=\"doc-hero\">, chiffres clés <div class=\"doc-stats\">. Le Markdown (#, **, |---|) est converti automatiquement.",
      input: z.object({ title: txt("Titre exact ou partiel du document à modifier"), content: optTxt("Nouveau contenu complet HTML ou Markdown", 200000), new_title: optTxt("Nouveau titre") }).strict(),
      run: async ({ db }, i) => {
        const row = await findByTitle(db, "skydoc_documents", "title", i.title, "id,title");
        const patch: Record<string, string> = { updated_at: new Date().toISOString() };
        if (i.content) patch.content = toDocHtml(i.content);
        if (i.new_title) patch.title = i.new_title.slice(0, 200);
        const { error } = await db.from("skydoc_documents").update(patch).eq("id", row.id);
        if (error) throw new Error(error.message);
        return ok({ modifie: patch.title ?? row.title }, `/skydoc/doc/${row.id}`);
      },
    },
  },
  skytab: {
    lire_tableur: {
      description: "Lire les données d'un tableur SKYTAB (par nom).",
      input: z.object({ name: txt("Nom exact ou partiel du tableur") }).strict(),
      run: async ({ db }, i) => {
        const row = await findByTitle(db, "skytab_sheets", "name", i.name, "id,name,data_text");
        return ok({ name: row.name, donnees: (row.data_text || "").slice(0, 5000) }, `/skytab/projet/${row.id}`);
      },
    },
    lister_tableurs: {
      description: "Lister les tableurs SKYTAB.",
      input: z.object({}).strict(),
      run: async ({ db }) => {
        const { data, error } = await db.from("skytab_sheets").select("id,name,updated_at").order("updated_at", { ascending: false }).limit(30);
        if (error) throw new Error(error.message);
        return ok({ tableurs: data }, "/skytab/dashboard");
      },
    },
    creer_tableur: {
      description: "Créer un tableur SKYTAB à partir de données CSV (avec en-têtes).",
      input: z.object({ name: txt("Nom du tableur"), csv: txt("Données CSV avec ligne d'en-têtes", 500000) }).strict(),
      run: async ({ db, userId }, i) => {
        const { data, error } = await db.from("skytab_sheets").insert({ user_id: userId, name: i.name.slice(0, 200), data_text: i.csv }).select("id,name").single();
        if (error) throw new Error(error.message);
        return ok(data, `/skytab/projet/${data.id}`);
      },
    },
  },
  skycloud: {
    nouveaux_fichiers: {
      description: "Lister les fichiers SKY CLOUD récents d'un dossier (nom), filtrés par type (ex: 'audio', 'pdf', 'image') et ancienneté. Idéal pour détecter les nouveaux fichiers dans une automatisation.",
      input: z.object({ dossier: optTxt("Nom du dossier SKY CLOUD", 120), type: optTxt("Type de fichier : audio, pdf, image…", 60), depuis_minutes: z.number().int().min(1).max(525600).optional().describe("Ancienneté maximale en minutes") }).strict(),
      run: async ({ db }, i) => {
        let q = db.from("skycloud_files").select("id,name,mime_type,size,created_at,folder_id").is("deleted_at", null).order("created_at", { ascending: false }).limit(50);
        if (i.dossier) {
          const { data: dirs, error } = await db.from("skycloud_folders").select("id,name").ilike("name", like(i.dossier)).limit(5);
          if (error) throw new Error(error.message);
          if (!dirs?.length) throw new Error(`Dossier « ${i.dossier} » introuvable dans SKY CLOUD.`);
          q = q.in("folder_id", dirs.map((d: { id: string }) => d.id));
        }
        if (i.type) q = q.ilike("mime_type", like(i.type));
        if (i.depuis_minutes) q = q.gte("created_at", new Date(Date.now() - i.depuis_minutes * 60_000).toISOString());
        const { data, error } = await q;
        if (error) throw new Error(error.message);
        return ok({ fichiers: data }, "/sky/cloud");
      },
    },
    chercher_fichiers: {
      description: "Lister/rechercher les fichiers et dossiers SKY CLOUD (recherche facultative).",
      input: z.object({ recherche: optTxt("Texte cherché dans les noms de fichiers et dossiers") }).strict(),
      run: async ({ db }, i) => {
        let f = db.from("skycloud_files").select("id,name,size,created_at").is("deleted_at", null).order("created_at", { ascending: false }).limit(30);
        let d = db.from("skycloud_folders").select("id,name").limit(30);
        if (i.recherche) { f = f.ilike("name", like(i.recherche)); d = d.ilike("name", like(i.recherche)); }
        const [files, folders] = await Promise.all([f, d]);
        if (files.error || folders.error) throw new Error("Lecture SKY CLOUD impossible.");
        return ok({ fichiers: files.data, dossiers: folders.data }, "/sky/cloud");
      },
    },
    creer_dossier: {
      description: "Créer un dossier SKY CLOUD.",
      input: z.object({ name: txt("Nom du dossier", 120) }).strict(),
      run: async ({ db, userId }, i) => {
        const { data: found } = await db.from("skycloud_folders").select("id,name").eq("user_id", userId).ilike("name", i.name.replace(/[%_\\]/g, "\\$&")).limit(1).maybeSingle();
        if (found) return ok({ ...(found as { id: string; name: string }), statut: "deja_existant" }, "/sky/cloud");
        const { data, error } = await db.from("skycloud_folders").insert({ user_id: userId, name: i.name.slice(0, 120) }).select("id,name").single();
        if (error) throw new Error(error.message);
        return ok(data, "/sky/cloud");
      },
    },
    enregistrer_fichier: {
      description: "Enregistrer un contenu texte (note, compte rendu, CSV, HTML, Markdown…) comme fichier dans SKY CLOUD (jamais pour tracer un transfert de pièce jointe). name avec extension (ex: rapport.md), content, folder_name ou folder_id facultatif.",
      input: z.object({ name: txt("Nom du fichier avec extension (ex : rapport.md)"), content: txt("Contenu texte du fichier", 1000000), mime_type: optTxt("Type MIME (déduit de l'extension sinon)", 120), folder_name: optTxt("Nom du dossier de destination (créé si absent)", 120), folder_id: uuid("Identifiant du dossier de destination").optional() }).strict(),
      run: async ({ db, userId }, i) => {
        const folder = await resolveCloudFolder(db, userId, i.folder_id, i.folder_name ?? "Documents Mackenzy");
        const ext = i.name.split(".").pop()?.toLowerCase() ?? "";
        const mime = i.mime_type || ({ md: "text/markdown", csv: "text/csv", html: "text/html", json: "application/json" } as Record<string, string>)[ext] || "text/plain";
        const r = await saveToCloud(db, userId, folder.id, i.name.slice(0, 200), new Blob([i.content], { type: mime }), mime);
        return ok({ dossier: folder.name, ...r }, "/sky/cloud");
      },
    },
  },
  planification: {
    consulter_postits: {
      description: "Lire les post-it du tableau d'un jour (day = AAAA-MM-JJ, défaut aujourd'hui).",
      input: z.object({ day: day("Jour AAAA-MM-JJ (défaut : aujourd'hui)").optional() }).strict(),
      run: async ({ db }, i) => {
        const day = i.day ?? new Date().toISOString().slice(0, 10);
        const { data, error } = await db.from("tep_stickies").select("id,kind,title,content,start_time,duration_min,done,email_to,email_sent").eq("day", day).order("created_at");
        if (error) throw new Error(error.message);
        return ok({ day, postits: data }, `/tep/planification/jour/${day}`);
      },
    },
    creer_postit: {
      description: "Poser un post-it sur le tableau d'un jour. kind = task | appointment | email | smart ; day AAAA-MM-JJ ; start_time HH:MM facultatif ; email_to pour un e-mail.",
      input: z.object({ day: day("Jour du tableau AAAA-MM-JJ"), kind: z.enum(["task", "appointment", "email", "smart"]).describe("Type de post-it"), title: txt("Titre du post-it"), content: optTxt("Contenu", 5000), start_time: z.string().regex(/^\d{2}:\d{2}$/, "Format HH:MM attendu").optional().describe("Heure HH:MM"), duration_min: z.number().int().min(5).max(1440).optional().describe("Durée en minutes"), email_to: z.string().email().optional().describe("Destinataire si kind = email") }).strict(),
      run: async ({ db, userId }, i) => {
        const { count } = await db.from("tep_stickies").select("id", { count: "exact", head: true }).eq("day", i.day);
        const n = count ?? 0;
        const { data, error } = await db.from("tep_stickies").insert({
          user_id: userId, day: i.day, kind: i.kind, title: i.title.slice(0, 200), content: i.content ?? "",
          start_time: i.start_time ?? null, duration_min: i.duration_min ?? null, email_to: i.email_to ?? null,
          x: 60 + (n % 4) * 270, y: 60 + Math.floor(n / 4) * 250,
        }).select("id,title,kind").single();
        if (error) throw new Error(error.message);
        return ok(data, `/tep/planification/jour/${i.day}`);
      },
    },
  },
};
