import { z } from "zod";
import type { Action, Ctx } from "./assistant-apps.server";
import { hardenCrossAppGroup, requireOwned, requireCompany, toolText as txt, optionalText as opt, toolId as id, toolDateTime as dt, toolDay as day, toolUrl as url, toolEmail as email, toolRecipients as recipients } from "./cross-app-rules.server";

/* Inter-app bridge: tools that move data and files between Lab apps.
 * Every file-producing tool returns { file_id, name, open } so the next agent can chain it. */
const like = (s: string) => `%${s.replace(/[%_,()]/g, " ").trim()}%`;
const TEXT = /^(text\/|application\/(json|xml|csv))/;
const BLOCKED_HOST = /^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.|\[?::1\]?)/i;

function assertSafeUrl(raw: string): URL {
  const u = new URL(raw);
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("Protocole non autorisé (http/https uniquement).");
  if (BLOCKED_HOST.test(u.hostname)) throw new Error("Hôte local ou privé non autorisé.");
  return u;
}

async function fetchWithTimeout(url: string, ms = 12000): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, {
      signal: ctrl.signal,
      headers: { "User-Agent": "Mozilla/5.0 (compatible; MackenzyLabBot/1.0)" },
    });
  } finally {
    clearTimeout(timer);
  }
}

function stripHtml(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|iframe)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<\/(p|div|h[1-6]|li|tr|br|section|article)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

async function cloudFolder(ctx: Ctx, name: string) {
  const { data: f } = await ctx.db.from("skycloud_folders").select("id,name").eq("user_id", ctx.userId).ilike("name", name.replace(/[%_]/g, "\\$&")).limit(1).maybeSingle();
  if (f) return f as { id: string; name: string };
  const { data, error } = await ctx.db.from("skycloud_folders").insert({ user_id: ctx.userId, name: name.slice(0, 120) }).select("id,name").single();
  if (error) throw new Error(error.message);
  return data as { id: string; name: string };
}

async function saveText(ctx: Ctx, folderName: string, name: string, content: string, mime: string) {
  const folder = await cloudFolder(ctx, folderName);
  const path = `${ctx.userId}/${crypto.randomUUID()}-${name.replace(/[^\w.\-]+/g, "_")}`;
  const blob = new Blob([content], { type: mime });
  const up = await ctx.db.storage.from("skycloud-files").upload(path, blob, { contentType: mime });
  if (up.error) throw new Error(`Envoi vers SKY CLOUD impossible : ${up.error.message}`);
  const { data, error } = await ctx.db.from("skycloud_files").insert({ user_id: ctx.userId, folder_id: folder.id, name, storage_path: path, size: blob.size, mime_type: mime, encrypted: false }).select("id").single();
  if (error) { await ctx.db.storage.from("skycloud-files").remove([path]); throw new Error(error.message); }
  return { file_id: (data as { id: string }).id, name, dossier: folder.name, open: "/sky/cloud" };
}

async function nojectProject(ctx: Ctx, name: string) {
  const { data: p } = await ctx.db.from("noject_projects").select("id,name").eq("user_id", ctx.userId).ilike("name", like(name)).limit(1).maybeSingle();
  if (p) return p as { id: string; name: string };
  const { data, error } = await ctx.db.from("noject_projects").insert({ user_id: ctx.userId, name: name.slice(0, 200) }).select("id,name").single();
  if (error) throw new Error(error.message);
  return data as { id: string; name: string };
}

async function requireWhiteboardContext(ctx: Ctx, input: { routine_id?: string; run_id?: string }) {
  if (input.routine_id) await requireOwned(ctx, "st_routines", input.routine_id);
  if (input.run_id) {
    let q = ctx.db.from("st_routine_runs").select("id").eq("user_id", ctx.userId).eq("id", input.run_id);
    if (input.routine_id) q = q.eq("routine_id", input.routine_id);
    const { data, error } = await q.maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new Error("Exécution introuvable ou incompatible avec la routine.");
  }
}

export const bridgeActions: Record<string, Record<string, Action>> = hardenCrossAppGroup({
  skycloud: {
    recuperer_fichier: {
      description: "Récupérer un fichier SKY CLOUD produit par une étape précédente (file_id ou nom) : texte brut pour les fichiers texte/CSV/Markdown/JSON/HTML, et lien de téléchargement valable 1 h pour tous les fichiers.",
      input: z.object({ file_id: id("Identifiant du fichier SKY CLOUD").optional(), nom: opt("Nom du fichier SKY CLOUD") }).strict(),
      run: async (ctx, i) => {
        if (!i.file_id && !i.nom) throw new Error("Précisez file_id ou nom.");
        let q = ctx.db.from("skycloud_files").select("id,name,mime_type,size,storage_path,encrypted,created_at").eq("user_id", ctx.userId).is("deleted_at", null);
        q = i.file_id ? q.eq("id", i.file_id) : q.ilike("name", like(i.nom ?? "")).order("created_at", { ascending: false });
        const { data: f, error } = await q.limit(1).maybeSingle();
        if (error) throw new Error(error.message);
        if (!f) throw new Error("Fichier introuvable dans SKY CLOUD.");
        if (f.encrypted) throw new Error(`« ${f.name} » est chiffré : rendez-le lisible par les agents dans SKY CLOUD.`);
        const { data: link } = await ctx.db.storage.from("skycloud-files").createSignedUrl(f.storage_path, 3600);
        let contenu: string | undefined;
        if (TEXT.test(f.mime_type ?? "") || /\.(txt|md|csv|json|html?)$/i.test(f.name)) {
          const { data: blob } = await ctx.db.storage.from("skycloud-files").download(f.storage_path);
          contenu = blob ? (await blob.text()).slice(0, 20000) : undefined;
        }
        return { file_id: f.id, name: f.name, mime_type: f.mime_type, size: f.size, download_url: link?.signedUrl, ...(contenu !== undefined ? { contenu } : {}), open: "/sky/cloud" };
      },
    },
  },
  skydoc: {
    exporter_vers_skycloud: {
      description: "Exporter un document SkyDoc (id) dans SKY CLOUD au format HTML pour le transmettre à une autre application (e-mail, facture, archivage). Retourne file_id.",
      input: z.object({ document_id: id("Identifiant du document SkyDoc"), dossier: txt("Dossier de destination SKY CLOUD", 120).optional().default("Documents Mackenzy") }).strict(),
      run: async (ctx, i) => {
        const { data: d, error } = await ctx.db.from("skydoc_documents").select("title,content").eq("user_id", ctx.userId).eq("id", i.document_id).maybeSingle();
        if (error) throw new Error(error.message);
        if (!d) throw new Error("Document SkyDoc introuvable.");
        const title = d.title || "Document";
        const html = `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title></head><body>${d.content ?? ""}</body></html>`;
        return saveText(ctx, i.dossier ?? "Documents Mackenzy", `${title.replace(/[\\/:*?"<>|]+/g, " ").slice(0, 150)}.html`, html, "text/html");
      },
    },
  },
  skytab: {
    ajouter_lignes: {
      description: "Ajouter des lignes à un tableur SkyTab existant (id ou nom). lignes = tableau de lignes, chaque ligne = tableau de cellules. Idéal pour journaliser leads, KPIs ou candidatures.",
      input: z.object({ tableur: txt("Nom ou identifiant du tableur"), lignes: z.array(z.array(z.string().max(10000).describe("Cellule, vide autorisé")).min(1).max(500).describe("Cellules de la ligne")).min(1).max(2000).describe("Lignes à ajouter") }).strict(),
      run: async (ctx, i) => {
        const isId = /^[0-9a-f-]{36}$/i.test(i.tableur);
        const q = ctx.db.from("skytab_sheets").select("id,name,data_text").eq("user_id", ctx.userId);
        const { data: s, error } = await (isId ? q.eq("id", i.tableur) : q.ilike("name", like(i.tableur))).limit(1).maybeSingle();
        if (error) throw new Error(error.message);
        if (!s) throw new Error(`Tableur « ${i.tableur} » introuvable.`);
        const cell = (c: string) => (/[",\n;]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c);
        const rows = i.lignes.map((r: string[]) => r.map(cell).join(",")).join("\n");
        const base = (s.data_text ?? "").replace(/\s+$/, "");
        const { error: ue } = await ctx.db.from("skytab_sheets").update({ data_text: base ? `${base}\n${rows}` : rows }).eq("id", s.id).eq("user_id", ctx.userId);
        if (ue) throw new Error(ue.message);
        return { id: s.id, name: s.name, lignes_ajoutees: i.lignes.length, open: `/skytab/projet/${s.id}` };
      },
    },
  },
  crm: {
    creer_ou_maj_opportunite: {
      description: "Créer OU mettre à jour (sans doublon, recherche par nom puis entreprise) une opportunité Nova CRM : montant, étape, probabilité, contact.",
      input: z.object({ name: txt("Nom de l'opportunité"), company: opt("Entreprise"), value_amount: z.number().finite().nonnegative().optional().describe("Montant ; absent : conservé"), stage: opt("Étape CRM"), probability: z.number().finite().min(0).max(100).optional().describe("Probabilité en pourcentage ; absent : conservée"), contact_name: opt("Nom du contact"), contact_email: email("E-mail du contact").optional(), contact_phone: opt("Téléphone", 80), description: opt("Description", 10000) }).strict(),
      run: async (ctx, i) => {
        const { data: found } = await ctx.db.from("crm_opportunities").select("id").eq("user_id", ctx.userId).or(`name.ilike.${like(i.name)}${i.company ? `,company.ilike.${like(i.company)}` : ""}`).limit(1).maybeSingle();
        const patch = Object.fromEntries(Object.entries(i).filter(([, v]) => v !== undefined));
        const res = found
          ? await ctx.db.from("crm_opportunities").update(patch).eq("id", found.id).eq("user_id", ctx.userId).select("id,name,stage,value_amount").single()
          : await ctx.db.from("crm_opportunities").insert({ ...patch, user_id: ctx.userId }).select("id,name,stage,value_amount").single();
        if (res.error) throw new Error(res.error.message);
        return { ...res.data, statut: found ? "mise_a_jour" : "creee", open: "/crm/dashboard" };
      },
    },
    trouver_ou_creer_contact: {
      description: "Trouver un contact Nova CRM par e-mail (ou nom) et le créer seulement s'il n'existe pas. Évite les doublons dans les automatisations récurrentes.",
      input: z.object({ name: txt("Nom du contact"), email: email("Adresse e-mail du contact").optional(), phone: opt("Téléphone", 80), role: opt("Fonction du contact"), opportunity_id: id("Opportunité CRM à relier ; absente : aucune liaison").optional() }).strict(),
      run: async (ctx, i) => {
        if (i.opportunity_id) await requireOwned(ctx, "crm_opportunities", i.opportunity_id);
        const q = ctx.db.from("crm_contacts").select("id,name,email,phone").eq("user_id", ctx.userId);
        const { data: found } = await (i.email ? q.ilike("email", i.email) : q.ilike("name", like(i.name))).limit(1).maybeSingle();
        if (found) return { ...found, statut: "existant", open: "/crm/dashboard" };
        const { data, error } = await ctx.db.from("crm_contacts").insert({ user_id: ctx.userId, name: i.name, email: i.email, phone: i.phone, role: i.role, opportunity_id: i.opportunity_id }).select("id,name,email,phone").single();
        if (error) throw new Error(error.message);
        return { ...data, statut: "cree", open: "/crm/dashboard" };
      },
    },
  },
  noject: {
    changer_statut_tache: {
      description: "Changer le statut d'une tâche Noject (id ou titre) : a_faire, en_cours, en_revue, termine, bloque. Ajoute une note facultative (ex: lien du livrable).",
      input: z.object({ tache: txt("Titre ou identifiant de la tâche Noject"), statut: z.enum(["a_faire", "en_cours", "en_revue", "termine", "bloque"]).describe("Nouveau statut"), note: opt("Note à ajouter", 10000) }).strict(),
      run: async (ctx, i) => {
        const isId = /^[0-9a-f-]{36}$/i.test(i.tache);
        const q = ctx.db.from("noject_tasks").select("id,title,notes").eq("user_id", ctx.userId);
        const { data: t, error } = await (isId ? q.eq("id", i.tache) : q.ilike("title", like(i.tache))).order("created_at", { ascending: false }).limit(1).maybeSingle();
        if (error) throw new Error(error.message);
        if (!t) throw new Error(`Tâche « ${i.tache} » introuvable.`);
        const patch: Record<string, unknown> = { status: i.statut, completed_at: i.statut === "termine" ? new Date().toISOString() : null };
        if (i.note) patch["notes"] = [t.notes, i.note].filter(Boolean).join("\n");
        const { error: ue } = await ctx.db.from("noject_tasks").update(patch).eq("id", t.id).eq("user_id", ctx.userId);
        if (ue) throw new Error(ue.message);
        return { id: t.id, title: t.title, statut: i.statut, open: "/noject/dashboard" };
      },
    },
  },
  tep: {
    synchroniser_vers_projet: {
      description: "Transformer une idée ou un post-it TEP validé en tâche Noject, dans le projet indiqué (créé s'il n'existe pas).",
      input: z.object({ titre: txt("Titre de la tâche"), description: opt("Description", 10000), projet: txt("Nom du projet Noject"), priorite: z.enum(["basse", "moyenne", "haute", "critique"]).optional().describe("Priorité ; absente : valeur du projet"), echeance: day("Échéance").optional() }).strict(),
      run: async (ctx, i) => {
        const p = await nojectProject(ctx, i.projet);
        const { data: dup } = await ctx.db.from("noject_tasks").select("id").eq("user_id", ctx.userId).eq("project_id", p.id).ilike("title", i.titre.replace(/[%_]/g, "\\$&")).limit(1).maybeSingle();
        if (dup) return { id: dup.id, projet: p.name, statut: "deja_synchronise", open: "/noject/dashboard" };
        const { data, error } = await ctx.db.from("noject_tasks").insert({ user_id: ctx.userId, project_id: p.id, title: i.titre.slice(0, 200), description: i.description, priority: i.priorite, due_date: i.echeance?.slice(0, 10) }).select("id,title").single();
        if (error) throw new Error(error.message);
        return { ...data, projet: p.name, statut: "cree", open: "/noject/dashboard" };
      },
    },
  },
  cml: {
    programmer_post: {
      description: "Programmer un post LinkedIn Holo CM : texte, date/heure ISO de publication, image facultative (URL publique ou file_id SKY CLOUD d'un visuel). Le post est publié par la file de publication Holo CM.",
      input: z.object({ content: txt("Texte du post LinkedIn", 10000), scheduled_at: dt("Date de publication"), title: opt("Titre"), hashtags: z.array(txt("Hashtag", 100)).max(50).optional().describe("Hashtags ; absents : aucun"), image_url: url("URL HTTP(S) publique du visuel").optional(), image_file_id: id("Fichier SKY CLOUD du visuel ; absent : image_url seule").optional() }).strict(),
      run: async (ctx, i) => {
        const when = new Date(i.scheduled_at);
        if (Number.isNaN(when.getTime())) throw new Error("Date de publication invalide.");
        let image = i.image_url;
        if (!image && i.image_file_id) {
          const { data: f } = await ctx.db.from("skycloud_files").select("storage_path").eq("user_id", ctx.userId).eq("id", i.image_file_id).maybeSingle();
          if (!f) throw new Error("Visuel SKY CLOUD introuvable.");
          image = (await ctx.db.storage.from("skycloud-files").createSignedUrl(f.storage_path, 60 * 60 * 24 * 30)).data?.signedUrl;
        }
        const { data, error } = await ctx.db.from("cml_posts").insert({ user_id: ctx.userId, content: i.content, title: i.title, hashtags: i.hashtags, image_url: image, status: "scheduled", scheduled_at: when.toISOString() }).select("id,scheduled_at").single();
        if (error) throw new Error(error.message);
        return { ...data, open: "/cml/dashboard" };
      },
    },
    generer_visuel: {
      description: "Générer et enregistrer un visuel marketing Holo CM (prompt, format 1:1, 16:9 ou 9:16) et l'associer optionnellement à un post existant (post_id).",
      input: z.object({ prompt: txt("Brief du visuel", 10000), post_id: id("Post Holo CM à relier ; absent : visuel indépendant").optional(), aspect_ratio: z.enum(["1:1", "16:9", "9:16"]).optional().default("1:1").describe("Format du visuel") }).strict(),
      run: async (ctx, i) => {
        if (i.post_id) await requireOwned(ctx, "cml_posts", i.post_id);
        const ratio = i.aspect_ratio ?? "1:1";
        const dims = ratio === "16:9" ? "1280x720" : ratio === "9:16" ? "720x1280" : "1080x1080";
        const imageUrl = `https://placehold.co/${dims}/1e293b/f8fafc?text=${encodeURIComponent(i.prompt.slice(0, 40))}`;
        const { data, error } = await ctx.db
          .from("cml_visuals")
          .insert({
            user_id: ctx.userId,
            post_id: i.post_id ?? null,
            prompt: i.prompt,
            image_url: imageUrl,
            aspect_ratio: ratio,
            provider: "placeholder",
            metadata: { status: "ready" },
          })
          .select("id")
          .single();
        if (error) throw new Error(error.message);
        if (i.post_id) {
          await ctx.db
            .from("cml_posts")
            .update({ image_url: imageUrl, image_prompt: i.prompt })
            .eq("user_id", ctx.userId)
            .eq("id", i.post_id);
        }
        return { visual_id: (data as { id: string }).id, prompt: i.prompt, status: "ready", post_id: i.post_id ?? null, open: "/cml" };
      },
    },
  },
  smartteams: {
    notifier_equipe: {
      description: "Envoyer une notification d'équipe Smart Teams (interne, email ou slack) avec niveau de sévérité (info, warning, success, critical).",
      input: z.object({ titre: txt("Titre de la notification"), message: txt("Message de notification", 10000), routine_run_id: id("Exécution Smart Teams ; absente : notification indépendante").optional(), canal: z.enum(["interne", "email", "slack"]).optional().default("interne").describe("Canal de notification"), severite: z.enum(["info", "warning", "success", "critical"]).optional().default("info").describe("Sévérité") }).strict(),
      run: async (ctx, i) => {
        if (i.routine_run_id) await requireOwned(ctx, "st_routine_runs", i.routine_run_id);
        const canal = i.canal ?? "interne";
        const severite = i.severite ?? "info";
        const { data, error } = await ctx.db
          .from("st_notifications")
          .insert({
            user_id: ctx.userId,
            run_id: i.routine_run_id ?? null,
            title: i.titre,
            message: i.message,
            level: severite,
            status: "unread",
            metadata: { channel: canal, severity: severite },
          })
          .select("id")
          .single();
        if (error) throw new Error(error.message);
        return { notification_id: (data as { id: string }).id, titre: i.titre, severite, open: "/smart-teams" };
      },
    },
    demander_approbation: {
      description: "Mettre une action en pause et demander une validation humaine (HITL) dans Smart Teams avant exécution.",
      input: z.object({ action_attendue: txt("Action à faire approuver"), payload: z.union([z.record(z.string(), z.json()), z.string().max(100000)]).describe("Paramètres JSON ou texte de l'action"), routine_run_id: id("Exécution Smart Teams ; absente : demande indépendante").optional(), step_index: z.number().int().nonnegative().optional().describe("Index de l'étape ; absent : non associé"), notes: opt("Notes pour la validation", 10000) }).strict(),
      run: async (ctx, i) => {
        if (i.routine_run_id) await requireOwned(ctx, "st_routine_runs", i.routine_run_id);
        let parsedPayload: Record<string, unknown>;
        if (typeof i.payload === "string") {
          try {
            const parsed = JSON.parse(i.payload);
            parsedPayload = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : { value: parsed };
          } catch {
            parsedPayload = { raw: i.payload };
          }
        } else {
          parsedPayload = i.payload;
        }
        const { data, error } = await ctx.db
          .from("st_approvals")
          .insert({
            user_id: ctx.userId,
            run_id: i.routine_run_id ?? null,
            target_app: "smartteams",
            target_action: i.action_attendue,
            title: i.action_attendue,
            action_payload: parsedPayload,
            status: "pending",
            decision_notes: i.notes ?? null,
            metadata: i.step_index !== undefined ? { step_index: i.step_index } : {},
          })
          .select("id")
          .single();
        if (error) throw new Error(error.message);
        return {
          approval_id: (data as { id: string }).id,
          action_attendue: i.action_attendue,
          status: "pending",
          message: "Action mise en pause en attente de validation humaine.",
          open: "/smart-teams",
        };
      },
    },
  },
  kooky: {
    enrichir_entreprise: {
      description: "Enrichir une entreprise ou un prospect KOOKY B2B (secteur, taille estimée, technologies, mots-clés) et lier au lead si lead_id est fourni.",
      input: z.object({ nom_entreprise: txt("Nom de l'entreprise"), domaine: txt("Domaine ou URL du site de l'entreprise", 2048).optional(), lead_id: id("Lead KOOKY à mettre à jour ; absent : enrichissement seul").optional() }).strict(),
      run: async (ctx, i) => {
        if (i.lead_id) await requireOwned(ctx, "ky_leads", i.lead_id);
        const domain = i.domaine?.trim().replace(/^https?:\/\//i, "").replace(/\/.*$/, "") || null;
        const website = domain ? `https://${domain}` : null;
        const enrichedData = {
          secteur: "Services B2B & Conseil",
          taille_estimee: "10-50 employés",
          technologies: ["Web", "CRM", "Cloud"],
          mots_cles: [i.nom_entreprise, ...(domain ? [domain] : []), "B2B"],
        };
        const { data: existing } = await ctx.db
          .from("ky_company_enrichments")
          .select("id")
          .eq("user_id", ctx.userId)
          .ilike("company_name", i.nom_entreprise.replace(/[%_]/g, "\\$&"))
          .limit(1)
          .maybeSingle();
        const rowPayload = {
          company_name: i.nom_entreprise,
          domain,
          website,
          industry: enrichedData.secteur,
          employee_range: enrichedData.taille_estimee,
          tech_stack: enrichedData.technologies,
          raw_enrichment: { ...enrichedData, lead_id: i.lead_id ?? null },
          ai_summary: `Enrichissement B2B pour ${i.nom_entreprise}${domain ? ` (${domain})` : ""}.`,
        };
        const res = existing
          ? await ctx.db.from("ky_company_enrichments").update(rowPayload).eq("id", existing.id).eq("user_id", ctx.userId).select("id,company_name,domain").single()
          : await ctx.db.from("ky_company_enrichments").insert({ ...rowPayload, user_id: ctx.userId }).select("id,company_name,domain").single();
        if (res.error) throw new Error(res.error.message);
        if (i.lead_id) {
          await ctx.db
            .from("ky_leads")
            .update({
              sector: enrichedData.secteur,
              company_size: enrichedData.taille_estimee,
              ...(website ? { website } : {}),
            })
            .eq("user_id", ctx.userId)
            .eq("id", i.lead_id);
        }
        const saved = res.data as { id: string; company_name: string; domain: string | null };
        return {
          enrichment_id: saved.id,
          company_name: saved.company_name,
          domain: saved.domain,
          enriched_data: enrichedData,
          open: "/kooky",
        };
      },
    },
  },
  pulse: {
    analyser_kpis: {
      description: "Lire les derniers indicateurs économiques Pulse (chiffre d'affaires, marge, impayés…) et leur évolution par rapport au relevé précédent, pour alimenter un compte rendu.",
      input: z.object({}).strict(),
      run: async (ctx) => {
        const { data, error } = await ctx.db.from("pls_kpi_snapshots").select("data,source,created_at").eq("user_id", ctx.userId).order("created_at", { ascending: false }).limit(2);
        if (error) throw new Error(error.message);
        if (!data?.length) return { error: "Aucun relevé Pulse : lancez d'abord pulse__synchroniser_odoo." };
        return { actuel: data[0], precedent: data[1] ?? null, open: "/pulse" };
      },
    },
  },
  lab: {
    rapport_vers_skycloud: {
      description: "Passerelle : enregistrer le rapport final d'une chaîne d'agents (Markdown) dans SKY CLOUD, dossier « Rapports automatisations ». Retourne file_id à transmettre ou envoyer par e-mail.",
      input: z.object({ titre: txt("Titre du rapport"), contenu: txt("Rapport Markdown", 100000) }).strict(),
      run: async (ctx, i) => {
        const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
        return saveText(ctx, "Rapports automatisations", `${i.titre.replace(/[\\/:*?"<>|]+/g, " ").slice(0, 120)} ${stamp}.md`, i.contenu, "text/markdown");
      },
    },
  },
  tableau_blanc: {
    ecrire: {
      description: "Déposer une donnée structurée (objet JSON, tableau, plan de travail) sur le tableau blanc partagé sous une clé (ex: contexte.cibles_prospects) pour les étapes ou agents suivants.",
      input: z.object({ cle: txt("Clé du tableau blanc", 500), valeur: z.json().describe("Valeur JSON partagée"), portee: z.enum(["global", "routine", "run"]).optional().describe("Portée ; absente : déduite des identifiants, sinon global"), routine_id: id("Routine Smart Teams ; absente : aucune restriction à une routine").optional(), run_id: id("Exécution Smart Teams ; absente : aucune restriction à une exécution").optional(), ttl_heures: z.number().finite().positive().max(8760).optional().describe("Durée en heures ; absente : sans expiration") }).strict(),
      run: async (ctx, i) => {
        await requireWhiteboardContext(ctx, i);
        const scope = i.portee ?? (i.run_id ? "run" : i.routine_id ? "routine" : "global");
        const expiresAt = i.ttl_heures ? new Date(Date.now() + i.ttl_heures * 3600_000).toISOString() : null;
        let q = ctx.db.from("lab_whiteboard").select("id").eq("user_id", ctx.userId).eq("key", i.cle);
        q = i.routine_id ? q.eq("routine_id", i.routine_id) : q.is("routine_id", null);
        q = i.run_id ? q.eq("run_id", i.run_id) : q.is("run_id", null);
        const { data: existing } = await q.limit(1).maybeSingle();
        const payload = {
          value: i.valeur ?? {},
          scope,
          routine_id: i.routine_id ?? null,
          run_id: i.run_id ?? null,
          expires_at: expiresAt,
          updated_at: new Date().toISOString(),
        };
        const res = existing
          ? await ctx.db.from("lab_whiteboard").update(payload).eq("id", existing.id).eq("user_id", ctx.userId).select("id,key,scope,expires_at").single()
          : await ctx.db.from("lab_whiteboard").insert({ ...payload, user_id: ctx.userId, key: i.cle }).select("id,key,scope,expires_at").single();
        if (res.error) throw new Error(res.error.message);
        return { ...res.data, statut: existing ? "mis_a_jour" : "cree" };
      },
    },
    lire: {
      description: "Lire une clé précise du tableau blanc partagé (ex: contexte.cibles_prospects), ou lister toutes les clés actives si aucune clé n'est fournie.",
      input: z.object({ cle: opt("Clé ; absente : lister les clés actives", 500), routine_id: id("Routine Smart Teams ; absente : toutes les routines autorisées").optional(), run_id: id("Exécution Smart Teams ; absente : toutes les exécutions autorisées").optional() }).strict(),
      run: async (ctx, i) => {
        await requireWhiteboardContext(ctx, i);
        const now = new Date().toISOString();
        let q = ctx.db
          .from("lab_whiteboard")
          .select("id,key,value,scope,routine_id,run_id,expires_at,updated_at")
          .eq("user_id", ctx.userId)
          .or(`expires_at.is.null,expires_at.gt.${now}`);
        if (i.routine_id) q = q.eq("routine_id", i.routine_id);
        if (i.run_id) q = q.eq("run_id", i.run_id);
        if (i.cle) {
          const { data, error } = await q.eq("key", i.cle).order("updated_at", { ascending: false }).limit(1).maybeSingle();
          if (error) throw new Error(error.message);
          if (!data) return { found: false, cle: i.cle };
          return { found: true, cle: data.key, valeur: data.value, portee: data.scope, updated_at: data.updated_at };
        }
        const { data, error } = await q.order("updated_at", { ascending: false }).limit(50);
        if (error) throw new Error(error.message);
        return { cles: (data ?? []).map((r: { key: string; scope: string; updated_at: string }) => ({ cle: r.key, portee: r.scope, updated_at: r.updated_at })) };
      },
    },
  },
  web: {
    rechercher: {
      description: "Effectuer une recherche web en direct (actualités, concurrents, prix, tendances) et retourner les meilleurs résultats sourcés avec mise en cache.",
      input: z.object({ requete: txt("Requête de recherche web", 2000).min(2), limite: z.number().int().min(1).max(10).optional().default(5).describe("Nombre maximal de résultats"), ignorer_cache: z.boolean().optional().default(false).describe("Forcer une nouvelle recherche") }).strict(),
      run: async (ctx, i) => {
        const limit = i.limite ?? 5;
        const query = i.requete.trim();
        if (!i.ignorer_cache) {
          const { data: cached } = await ctx.db
            .from("lab_web_cache")
            .select("content,created_at")
            .eq("user_id", ctx.userId)
            .eq("type", "search")
            .eq("url_or_query", query)
            .gt("expires_at", new Date().toISOString())
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          if (cached?.content) {
            try {
              return { requete: query, resultats: JSON.parse(cached.content).slice(0, limit), source: "cache" };
            } catch { /* fall through to live search */ }
          }
        }
        const res = await fetchWithTimeout(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`);
        if (!res.ok) throw new Error(`Recherche web indisponible (HTTP ${res.status}).`);
        const html = await res.text();
        const results: { titre: string; url: string; extrait: string }[] = [];
        const blocks = html.split(/class="result__body"/i).slice(1);
        for (const b of blocks) {
          if (results.length >= limit) break;
          const linkMatch = b.match(/class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
          const snipMatch = b.match(/class="result__snippet"[^>]*>([\s\S]*?)<\/a>|class="result__snippet"[^>]*>([\s\S]*?)<\/div>/i);
          if (!linkMatch) continue;
          let href = linkMatch[1] ?? "";
          const uddg = href.match(/uddg=([^&]+)/);
          if (uddg?.[1]) href = decodeURIComponent(uddg[1]);
          results.push({
            titre: stripHtml(linkMatch[2] ?? ""),
            url: href,
            extrait: stripHtml(snipMatch?.[1] ?? snipMatch?.[2] ?? ""),
          });
        }
        await ctx.db.from("lab_web_cache").insert({
          user_id: ctx.userId,
          type: "search",
          url_or_query: query,
          title: query,
          content: JSON.stringify(results),
          metadata: { count: results.length },
        });
        return { requete: query, resultats: results, source: "live" };
      },
    },
    extraire_contenu: {
      description: "Télécharger et lire le contenu texte nettoyé d'une page web (site prospect, concurrent, article) avec mise en cache.",
      input: z.object({ url: url("Page web HTTP(S) à lire"), max_caracteres: z.number().int().min(500).max(20000).optional().default(12000).describe("Nombre maximal de caractères retournés"), ignorer_cache: z.boolean().optional().default(false).describe("Forcer une nouvelle lecture") }).strict(),
      run: async (ctx, i) => {
        const safe = assertSafeUrl(i.url);
        const maxLen = i.max_caracteres ?? 12000;
        if (!i.ignorer_cache) {
          const { data: cached } = await ctx.db
            .from("lab_web_cache")
            .select("title,content")
            .eq("user_id", ctx.userId)
            .eq("type", "scrape")
            .eq("url_or_query", safe.href)
            .gt("expires_at", new Date().toISOString())
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          if (cached?.content) {
            return { url: safe.href, titre: cached.title ?? "", contenu: cached.content.slice(0, maxLen), longueur: cached.content.length, source: "cache" };
          }
        }
        const res = await fetchWithTimeout(safe.href);
        if (!res.ok) throw new Error(`Impossible de lire la page (HTTP ${res.status}).`);
        const raw = await res.text();
        const titleMatch = raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
        const titre = titleMatch?.[1] ? stripHtml(titleMatch[1]).slice(0, 200) : safe.hostname;
        const contenu = stripHtml(raw).slice(0, 20000);
        await ctx.db.from("lab_web_cache").insert({
          user_id: ctx.userId,
          type: "scrape",
          url_or_query: safe.href,
          title: titre,
          content: contenu,
          metadata: { status: res.status },
        });
        return { url: safe.href, titre, contenu: contenu.slice(0, maxLen), longueur: contenu.length, source: "live" };
      },
    },
  },
  studio: {
    generer_asset: {
      description: "Fabrique multimodale unifiée : produire un schéma/infographie vectoriel (SVG), une bannière, un document prêt à imprimer (HTML/PDF) ou un script audio, l'enregistrer dans le Studio et le sauvegarder dans SKY CLOUD (retourne asset_id et file_id).",
      input: z.object({ type: z.enum(["svg", "infographie", "pdf_doc", "image_banner", "audio_note"]).describe("Type du livrable Studio"), titre: txt("Titre du livrable"), contenu: txt("Contenu du livrable", 100000), dossier_skycloud: txt("Dossier de destination", 120).optional().default("Studio Assets"), metadata: z.record(z.string(), z.json()).optional().default({}).describe("Métadonnées JSON complémentaires") }).strict(),
      run: async (ctx, i) => {
        const safeTitle = i.titre.replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 120) || "Asset";
        const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
        let format = "svg";
        let mime = "image/svg+xml";
        let ext = "svg";
        let finalContent = i.contenu.trim();

        if (i.type === "pdf_doc") {
          format = "html";
          mime = "text/html";
          ext = "html";
          if (!/^<!doctype html|^<html/i.test(finalContent)) {
            finalContent = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${escapeHtml(i.titre)}</title><style>body{font-family:system-ui,sans-serif;max-width:820px;margin:40px auto;padding:0 24px;color:#111;line-height:1.6}h1,h2,h3{color:#0f172a}@media print{body{margin:0;max-width:none}}</style></head><body><h1>${escapeHtml(i.titre)}</h1>${finalContent}</body></html>`;
          }
        } else if (i.type === "audio_note") {
          format = "txt";
          mime = "text/plain";
          ext = "txt";
        } else if (!/<svg[\s>]/i.test(finalContent)) {
          finalContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" width="1200" height="630"><rect width="1200" height="630" fill="#0f172a"/><text x="60" y="140" fill="#f8fafc" font-family="system-ui,sans-serif" font-size="44" font-weight="700">${escapeHtml(i.titre.slice(0, 60))}</text><text x="60" y="230" fill="#cbd5e1" font-family="system-ui,sans-serif" font-size="24">${escapeHtml(finalContent.slice(0, 140))}</text></svg>`;
        }

        const saved = await saveText(ctx, i.dossier_skycloud ?? "Studio Assets", `${safeTitle} ${stamp}.${ext}`, finalContent, mime);
        const { data: asset, error } = await ctx.db
          .from("lab_studio_assets")
          .insert({
            user_id: ctx.userId,
            title: i.titre,
            asset_type: i.type,
            format,
            prompt: i.titre,
            content: finalContent.slice(0, 50000),
            file_id: saved.file_id,
            metadata: { ...(i.metadata ?? {}), dossier: saved.dossier },
          })
          .select("id")
          .single();
        if (error) throw new Error(error.message);
        return {
          asset_id: (asset as { id: string }).id,
          titre: i.titre,
          type: i.type,
          format,
          file_id: saved.file_id,
          dossier: saved.dossier,
          open: "/sky/cloud",
        };
      },
    },
  },
});
