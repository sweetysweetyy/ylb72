import { z } from "zod";
import type { Action, Ctx } from "./assistant-apps.server";
import { hardenCrossAppGroup, requireOwned, requireCompany, toolText as txt, optionalText as opt, toolId as id, toolDateTime as dt, toolDay as day, toolUrl as url, toolEmail as email, toolRecipients as recipients } from "./cross-app-rules.server";
import { resolveLinkTarget } from "@/bizcontacts/lib/link-registry";
import { gunyCrossActions } from "@/guny/lib/aura-actions.server";

/* Cross-app toolbox shared by Mackenzy and Smart Teams.
 * Every tool works on the user's real rows through the user-scoped client (RLS) and returns { id, name, open } for chaining. */
const like = (s: string) => `%${s.replace(/[%_,()]/g, " ").trim()}%`;
const uuid = z.string().uuid();
const fail = (e: { message: string } | null) => { if (e) throw new Error(e.message); };

async function linkContact(ctx: Ctx, contactId: string, appSlug: string, table: string, targetId: string) {
  await requireOwned(ctx, "biz_contacts", contactId);
  const { app, target } = resolveLinkTarget(appSlug, table);
  let targetQuery = ctx.db.from(target.table).select([...target.fields, ...(target.table.startsWith("skc_") ? ["company_id"] : [])].join(",")).eq("id", targetId);
  if (target.table.startsWith("skc_")) {
    const { data: memberships, error: membershipError } = await ctx.db.from("skc_company_memberships")
      .select("company_id").eq("user_id", ctx.userId).eq("status", "active");
    fail(membershipError);
    const companyIds = (memberships ?? []).map((item: { company_id: string }) => item.company_id);
    if (!companyIds.length) throw new Error("Société cible inaccessible.");
    targetQuery = targetQuery.in("company_id", companyIds);
  } else targetQuery = targetQuery.eq(target.table === "pst_calls" ? "owner_id" : "user_id", ctx.userId);
  const { data: row, error } = await targetQuery.maybeSingle();
  if (error || !row) throw new Error("Élément cible introuvable ou inaccessible.");
  if (target.table.startsWith("skc_")) {
    const companyId = (row as unknown as Record<string, unknown>)["company_id"];
    if (typeof companyId !== "string") throw new Error("Société cible introuvable.");
    await requireCompany(ctx, companyId);
  }
  const label = String((row as unknown as Record<string, unknown>)[target.labelField] || targetId);
  const { data: dup } = await ctx.db.from("biz_links").select("id").eq("user_id", ctx.userId).eq("contact_id", contactId).eq("app_slug", app.slug).eq("target_table", table).eq("target_id", targetId).limit(1).maybeSingle();
  if (dup) return { id: (dup as { id: string }).id, name: label, deja_lie: true };
  const { data, error: ie } = await ctx.db.from("biz_links").insert({ user_id: ctx.userId, contact_id: contactId, app_slug: app.slug, target_table: table, target_id: targetId, label }).select("id").single();
  fail(ie);
  return { id: (data as { id: string }).id, name: label, deja_lie: false };
}

async function memberChannels(ctx: Ctx): Promise<string[]> {
  const { data, error } = await ctx.db.from("skt_channel_members").select("channel_id").eq("user_id", ctx.userId);
  fail(error);
  const ids = (data ?? []).map((row: { channel_id: string }) => row.channel_id);
  if (!ids.length) throw new Error("Aucun canal SkyTalky accessible.");
  return ids;
}

async function postMessage(ctx: Ctx, channelId: string, content: string, parentId: string | null) {
  const { data: membership, error: memberError } = await ctx.db.from("skt_channel_members").select("id").eq("user_id", ctx.userId).eq("channel_id", channelId).maybeSingle();
  fail(memberError);
  if (!membership) throw new Error("Canal SkyTalky inaccessible.");
  const { data, error } = await ctx.db.from("skt_messages").insert({ channel_id: channelId, user_id: ctx.userId, content: content.slice(0, 8000), message_type: "text", parent_id: parentId }).select("id,channel_id,parent_id").single();
  fail(error);
  return { ...(data as object), open: "/skytalky/dashboard" };
}

export const crossActions: Record<string, Record<string, Action>> = hardenCrossAppGroup({
  guny: gunyCrossActions,
  skytalky: {
    poster_message: {
      description: "Publier un message texte (synthèse, alerte) dans un canal SkyTalky dont l'utilisateur est membre (canal = id ou nom).",
      input: z.object({ canal: txt("Nom ou identifiant du canal SkyTalky"), message: txt("Message à publier", 8000) }).strict(),
      run: async (ctx, i) => {
        const channelIds = await memberChannels(ctx);
        const q = ctx.db.from("skt_channels").select("id,name").in("id", channelIds);
        const { data: c, error } = await (uuid.safeParse(i.canal).success ? q.eq("id", i.canal) : q.ilike("name", like(i.canal.replace(/^#/, "")))).limit(1).maybeSingle();
        fail(error);
        if (!c) throw new Error(`Canal « ${i.canal} » introuvable ou non accessible.`);
        return { ...(await postMessage(ctx, c.id, i.message, null)), name: c.name };
      },
    },
    repondre_fil: {
      description: "Répondre dans le fil d'un message SkyTalky existant (message_id).",
      input: z.object({ message_id: id("Message auquel répondre"), message: txt("Réponse à publier", 8000) }).strict(),
      run: async (ctx, i) => {
        const channelIds = await memberChannels(ctx);
        const { data: m, error } = await ctx.db.from("skt_messages").select("id,channel_id,parent_id").in("channel_id", channelIds).eq("id", i.message_id).maybeSingle();
        fail(error);
        if (!m) throw new Error("Message introuvable ou non accessible.");
        return postMessage(ctx, m.channel_id, i.message, m.parent_id ?? m.id);
      },
    },
  },
  sendy: {
    preparer_brouillon_email: {
      description: "Rédiger un brouillon d'e-mail dans Sendy (dossier Brouillons) SANS l'envoyer, pour validation humaine.",
      input: z.object({ to: recipients("Destinataires séparés par virgules ou points-virgules"), subject: txt("Objet du brouillon", 300), body: txt("Corps du brouillon", 100000), from: email("Adresse de l'expéditeur ; absente : non renseignée").optional() }).strict(),
      run: async (ctx, i) => {
        const { data, error } = await ctx.db.from("sendy_mail_messages").insert({ user_id: ctx.userId, folder: "drafts", from_address: i.from ?? "", to_addresses: i.to, subject: i.subject.slice(0, 300), body_text: i.body, is_read: true, app_source: "agent" }).select("id,subject").single();
        fail(error);
        if (!data) throw new Error("Enregistrement non créé.");
        return { id: data.id, name: data.subject, envoye: false, open: "/sendy" };
      },
    },
  },
  calendsky: {
    trouver_disponibilites: {
      description: "Proposer des créneaux libres dans le planning CalendSky (jours ouvrés, 9h-18h UTC par défaut) sur les N prochains jours.",
      input: z.object({ duree_min: z.number().int().min(15).max(480).optional().default(60).describe("Durée du créneau en minutes"), jours: z.number().int().min(1).max(30).optional().default(7).describe("Nombre de jours à explorer"), nombre: z.number().int().min(1).max(10).optional().default(3).describe("Nombre de créneaux"), debut_heure: z.number().int().min(0).max(23).optional().default(9).describe("Début de la journée en heure UTC"), fin_heure: z.number().int().min(1).max(24).optional().default(18).describe("Fin de la journée en heure UTC") }).strict(),
      run: async (ctx, i) => {
        if (i.fin_heure <= i.debut_heure || i.duree_min > (i.fin_heure - i.debut_heure) * 60) throw new Error("Durée ou plage horaire incompatible.");
        const dur = (i.duree_min ?? 60) * 60000, n = i.nombre ?? 3, h0 = i.debut_heure ?? 9, h1 = i.fin_heure ?? 18;
        const from = new Date(), to = new Date(from.getTime() + (i.jours ?? 7) * 86400000);
        const { data, error } = await ctx.db.from("calendsky_appointments").select("start_at,end_at,status").eq("user_id", ctx.userId).lt("start_at", to.toISOString()).gt("end_at", from.toISOString());
        fail(error);
        const busy = (data ?? []).filter((a) => a.status !== "annule").map((a) => [Date.parse(a.start_at), Date.parse(a.end_at)]);
        const slots: { debut: string; fin: string }[] = [];
        for (let d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate())); d < to && slots.length < n; d = new Date(d.getTime() + 86400000)) {
          if (d.getUTCDay() === 0 || d.getUTCDay() === 6) continue;
          for (let t = d.getTime() + h0 * 3600000; t + dur <= d.getTime() + h1 * 3600000 && slots.length < n; t += 30 * 60000) {
            if (t < from.getTime() || busy.some(([s, e]) => t < e && t + dur > s)) continue;
            slots.push({ debut: new Date(t).toISOString(), fin: new Date(t + dur).toISOString() });
            t += dur - 30 * 60000;
          }
        }
        return { creneaux: slots, open: "/calendsky/planning" };
      },
    },
  },
  bizcontacts: {
    lier_vers_crm_ou_odoo: {
      description: "Relier une fiche Biz Contacts (contact_id) à un élément d'une autre app autorisée : app_slug + table (ex. crm/crm_opportunities, kooky/ky_leads) + target_id.",
      input: z.object({ contact_id: id("Contact Biz Contacts à relier"), app_slug: txt("Application cible autorisée", 100), table: txt("Table cible autorisée", 100), target_id: id("Identifiant de l'élément cible") }).strict(),
      run: async (ctx, i) => ({ ...(await linkContact(ctx, i.contact_id, i.app_slug, i.table, i.target_id)), open: "/bizcontacts" }),
    },
    mettre_a_jour_statut: {
      description: "Changer le statut relationnel d'un contact Biz Contacts, son score (0-100) et ajouter une note de qualification.",
      input: z.object({ contact_id: id("Contact Biz Contacts à qualifier"), statut: opt("Statut relationnel", 100), score: z.number().int().min(0).max(100).optional().describe("Score relationnel ; absent : conservé"), note: opt("Note de qualification", 10000) }).strict(),
      run: async (ctx, i) => {
        await requireOwned(ctx, "biz_contacts", i.contact_id);
        const patch: Record<string, unknown> = {};
        if (i.statut) patch.status = i.statut;
        if (i.score !== undefined) patch.relation_score = i.score;
        if (Object.keys(patch).length) fail((await ctx.db.from("biz_contacts").update(patch).eq("id", i.contact_id).eq("user_id", ctx.userId)).error);
        if (i.note) fail((await ctx.db.from("biz_interactions").insert({ user_id: ctx.userId, contact_id: i.contact_id, kind: "note", content: i.note })).error);
        return { id: i.contact_id, ...patch, note_ajoutee: !!i.note, open: "/bizcontacts" };
      },
    },
  },
  kooky: {
    convertir_lead_en_contact: {
      description: "Transformer un lead KOOKY (lead_id) en contact qualifié Biz Contacts, relié au lead.",
      input: z.object({ lead_id: id("Lead KOOKY à convertir"), prenom: opt("Prénom"), nom: opt("Nom"), poste: opt("Poste") }).strict(),
      run: async (ctx, i) => {
        const { data: l, error } = await ctx.db.from("ky_leads").select("id,company_name,email,phone,website,city,summary").eq("user_id", ctx.userId).eq("id", i.lead_id).maybeSingle();
        fail(error);
        if (!l) throw new Error("Lead KOOKY introuvable.");
        const { data: c, error: ce } = await ctx.db.from("biz_contacts").insert({ user_id: ctx.userId, company: l.company_name, email: l.email ?? "", phone: l.phone ?? "", website: l.website ?? "", location: l.city ?? "", first_name: i.prenom ?? "", last_name: i.nom ?? "", title: i.poste ?? "", met_context: "Lead KOOKY", status: "prospect" }).select("id").single();
        fail(ce);
        if (!c) throw new Error("Contact non créé.");
        await linkContact(ctx, c.id, "kooky", "ky_leads", l.id).catch(() => null);
        return { id: c.id, name: l.company_name, lead_id: l.id, open: "/bizcontacts" };
      },
    },
  },
  pulsesupport: {
    creer_rappel_dans_calendsky: {
      description: "Convertir un appel PulseSupport (call_id) avec demande de rappel en rendez-vous CalendSky.",
      input: z.object({ call_id: id("Appel PulseSupport source"), debut: dt("Début du rappel"), duree_min: z.number().int().min(5).max(240).optional().default(15).describe("Durée du rappel en minutes") }).strict(),
      run: async (ctx, i) => {
        const { data: call, error } = await ctx.db.from("pst_calls").select("id,customer_name,ai_summary").eq("owner_id", ctx.userId).eq("id", i.call_id).maybeSingle();
        fail(error);
        if (!call) throw new Error("Appel PulseSupport introuvable.");
        const start = new Date(i.debut);
        if (Number.isNaN(start.getTime())) throw new Error("Date de début invalide.");
        const end = new Date(start.getTime() + (i.duree_min ?? 15) * 60000);
        const { data, error: ie } = await ctx.db.from("calendsky_appointments").insert({ user_id: ctx.userId, title: `Rappel ${call.customer_name ?? "client"}`.slice(0, 200), client: call.customer_name, start_at: start.toISOString(), end_at: end.toISOString(), category: "rappel", notes: call.ai_summary }).select("id,title").single();
        fail(ie);
        if (!data) throw new Error("Enregistrement non créé.");
        return { id: data.id, name: data.title, open: "/calendsky/planning" };
      },
    },
  },
  dnamuse: {
    extraire_charte_marque: {
      description: "Lire la charte d'une marque DNA Muse (id ou nom) : brief, ton, valeurs et kit pour rédiger dans son style.",
      input: z.object({ marque: txt("Nom ou identifiant de la marque DNA Muse") }).strict(),
      run: async (ctx, i) => {
        const q = ctx.db.from("dna_brands").select("id,name,brief,kit").eq("user_id", ctx.userId);
        const { data, error } = await (uuid.safeParse(i.marque).success ? q.eq("id", i.marque) : q.ilike("name", like(i.marque))).limit(1).maybeSingle();
        fail(error);
        if (!data) throw new Error("Marque introuvable.");
        return { ...data, open: "/dnamuse/dashboard" };
      },
    },
  },
  cml: {
    programmer_post_avec_image: {
      description: "Programmer un post LinkedIn Holo CM (scheduled_at ISO) avec une image existante (lien SKY CLOUD ou Studio).",
      input: z.object({ content: txt("Texte LinkedIn", 10000), scheduled_at: dt("Date de publication"), image_url: url("URL HTTP(S) de l'image"), title: opt("Titre du post") }).strict(),
      run: async (ctx, i) => {
        const { data, error } = await ctx.db.from("cml_posts").insert({ user_id: ctx.userId, content: i.content, title: i.title ?? null, scheduled_at: i.scheduled_at, image_url: i.image_url, status: "scheduled" }).select("id").single();
        fail(error);
        if (!data) throw new Error("Enregistrement non créé.");
        return { id: data.id, name: i.title ?? "Post LinkedIn", open: "/cml/dashboard" };
      },
    },
  },
  pageweaver: {
    injecter_contenu_section: {
      description: "Remplacer un texte précis par un nouveau texte dans la page d'un projet Page Weaver (projet = id ou nom).",
      input: z.object({ projet: txt("Nom ou identifiant du projet Page Weaver"), texte_actuel: z.string().min(2).max(100000).describe("Texte exact à remplacer"), nouveau_texte: z.string().max(100000).describe("Texte de remplacement, vide pour supprimer") }).strict(),
      run: async (ctx, i) => {
        const q = ctx.db.from("pw_projects").select("id,name,page_html").eq("user_id", ctx.userId);
        const { data: p, error } = await (uuid.safeParse(i.projet).success ? q.eq("id", i.projet) : q.ilike("name", like(i.projet))).limit(1).maybeSingle();
        fail(error);
        if (!p?.page_html) throw new Error("Projet introuvable ou page pas encore générée.");
        if (!p.page_html.includes(i.texte_actuel)) throw new Error("Texte actuel introuvable dans la page.");
        const safe = i.nouveau_texte.replace(/</g, "&lt;").replace(/>/g, "&gt;");
        fail((await ctx.db.from("pw_projects").update({ page_html: p.page_html.replace(i.texte_actuel, safe) }).eq("id", p.id).eq("user_id", ctx.userId)).error);
        return { id: p.id, name: p.name, open: "/pageweaver" };
      },
    },
  },
  skyvente: {
    generer_facture_depuis_devis: {
      description: "Créer une facture BROUILLON Sky Vente à partir d'un devis ou bon de commande existant (document_id), lignes et totaux copiés.",
      input: z.object({ document_id: id("Devis ou commande Sky Vente source") }).strict(),
      run: async (ctx, i) => {
        const { data: d, error } = await ctx.db.from("sv_documents").select("*").eq("user_id", ctx.userId).eq("id", i.document_id).maybeSingle();
        fail(error);
        if (!d) throw new Error("Document Sky Vente introuvable.");
        if (d.type !== "quote" && d.type !== "order") throw new Error("Seuls un devis ou un bon de commande peuvent être facturés.");
        const now = new Date().toISOString();
        const { data, error: ie } = await ctx.db.from("sv_documents").insert({ user_id: ctx.userId, type: "invoice", number: null, status: "draft", title: d.title, contact_id: d.contact_id, parent_id: d.id, client: d.client, items: d.items, issue_date: now.slice(0, 10), notes: d.notes, global_discount: d.global_discount, total_ht: d.total_ht, total_vat: d.total_vat, total_ttc: d.total_ttc, history: [{ at: now, label: `Facture créée par un agent depuis ${d.number ?? "le document"}` }] }).select("id").single();
        fail(ie);
        if (!data) throw new Error("Enregistrement non créé.");
        return { id: data.id, name: `Facture brouillon (${d.number ?? d.title ?? ""})`, total_ttc: d.total_ttc, open: "/skyvente" };
      },
    },
  },
  caisse: {
    synthese_journaliere_caisse: {
      description: "Synthèse des ventes Caisse Vocale d'un jour (AAAA-MM-JJ, aujourd'hui par défaut) : total, nombre, panier moyen, articles phares.",
      input: z.object({ date: day("Jour de la synthèse ; absent : aujourd'hui UTC").optional() }).strict(),
      run: async (ctx, i) => {
        const day = i.date ?? new Date().toISOString().slice(0, 10);
        const { data, error } = await ctx.db.from("cv_sales").select("product_name,amount").eq("user_id", ctx.userId).gte("created_at", `${day}T00:00:00Z`).lt("created_at", new Date(Date.parse(`${day}T00:00:00Z`) + 86400000).toISOString());
        fail(error);
        const rows = data ?? [];
        const total = rows.reduce((s, r) => s + Number(r.amount || 0), 0);
        const by: Record<string, { quantite: number; montant: number }> = {};
        for (const r of rows) { const k = r.product_name; by[k] = { quantite: (by[k]?.quantite ?? 0) + 1, montant: (by[k]?.montant ?? 0) + Number(r.amount || 0) }; }
        const top = Object.entries(by).sort((a, b) => b[1].montant - a[1].montant).slice(0, 5).map(([produit, v]) => ({ produit, ...v }));
        return { date: day, total: Math.round(total * 100) / 100, ventes: rows.length, panier_moyen: rows.length ? Math.round((total / rows.length) * 100) / 100 : 0, articles_phares: top, open: "/caisse" };
      },
    },
  },
  skycomptable: {
    rapprocher_facture_bancaire: {
      description: "Vérifier si les factures SkyComptable d'une société (company_id) sont réglées : total facturé vs paiements enregistrés, reste dû par facture.",
      input: z.object({ company_id: id("Société SkyComptable autorisée"), facture_id: id("Facture à vérifier ; absente : toutes les factures de la société").optional() }).strict(),
      run: async (ctx, i) => {
        await requireCompany(ctx, i.company_id);
        let q = ctx.db.from("skc_invoice_documents").select("id,invoice_number,total,status,due_date").eq("company_id", i.company_id);
        if (i.facture_id) q = q.eq("id", i.facture_id);
        const { data: inv, error } = await q.limit(200);
        fail(error);
        const ids = (inv ?? []).map((f) => f.id);
        const { data: pay, error: pe } = ids.length ? await ctx.db.from("skc_payments").select("invoice_id,amount,status").eq("company_id", i.company_id).in("invoice_id", ids) : { data: [], error: null };
        fail(pe);
        const paid: Record<string, number> = {};
        for (const p of pay ?? []) if (p.status !== "cancelled") paid[p.invoice_id] = (paid[p.invoice_id] ?? 0) + Number(p.amount);
        const items = (inv ?? []).map((f) => { const r = Math.round((Number(f.total) - (paid[f.id] ?? 0)) * 100) / 100; return { id: f.id, name: f.invoice_number, total: f.total, paye: paid[f.id] ?? 0, reste_du: r, rapprochee: r <= 0, echeance: f.due_date }; });
        return { factures: items, non_reglees: items.filter((x) => !x.rapprochee).length, open: "/skycomptable/factures" };
      },
    },
  },
  skytab: {
    lire_tableau_complet: {
      description: "Lire un tableur SkyTab (id ou nom) : colonnes et lignes structurées.",
      input: z.object({ tableur: txt("Nom ou identifiant du tableur"), max_lignes: z.number().int().min(1).max(2000).optional().default(500).describe("Nombre maximal de lignes retournées") }).strict(),
      run: async (ctx, i) => {
        const q = ctx.db.from("skytab_sheets").select("id,name,data_text").eq("user_id", ctx.userId);
        const { data: s, error } = await (uuid.safeParse(i.tableur).success ? q.eq("id", i.tableur) : q.ilike("name", like(i.tableur))).limit(1).maybeSingle();
        fail(error);
        if (!s) throw new Error("Tableur introuvable.");
        const parse = (line: string) => { const out: string[] = []; let cur = "", qd = false; for (let k = 0; k < line.length; k++) { const ch = line[k]; if (qd) { if (ch === '"' && line[k + 1] === '"') { cur += '"'; k++; } else if (ch === '"') qd = false; else cur += ch; } else if (ch === '"') qd = true; else if (ch === "," || ch === ";" || ch === "\t") { out.push(cur); cur = ""; } else cur += ch; } out.push(cur); return out; };
        const lines = (s.data_text ?? "").split(/\r?\n/).filter((l: string) => l.trim());
        const [head = [], ...rows] = lines.map(parse);
        return { id: s.id, name: s.name, colonnes: head, lignes: rows.slice(0, i.max_lignes ?? 500), total_lignes: rows.length, open: `/skytab/projet/${s.id}` };
      },
    },
  },
  skydoc: {
    generer_compte_rendu: {
      description: "Créer un compte rendu structuré dans SkyDoc : titre + sections (titre, contenu) rédigées à partir d'échanges.",
      input: z.object({ titre: txt("Titre du compte rendu"), sections: z.array(z.object({ titre: txt("Titre de la section"), contenu: txt("Contenu de la section", 100000) }).strict().describe("Section du compte rendu")).min(1).max(100).describe("Sections du compte rendu") }).strict(),
      run: async (ctx, i) => {
        const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
        const html = `<h1>${esc(i.titre)}</h1>` + i.sections.map((x: { titre: string; contenu: string }) => `<h2>${esc(x.titre)}</h2>${esc(x.contenu).split(/\n+/).map((p) => `<p>${p}</p>`).join("")}`).join("");
        const { data, error } = await ctx.db.from("skydoc_documents").insert({ user_id: ctx.userId, title: i.titre.slice(0, 200), content: html }).select("id").single();
        fail(error);
        if (!data) throw new Error("Enregistrement non créé.");
        return { id: data.id, name: i.titre, open: "/skydoc/dashboard" };
      },
    },
  },
  ecoflux: {
    declencher_etape_processus: {
      description: "Faire avancer un processus Ecoflux (processus_id) à l'étape suivante : draft → clarifying → reengineering → round_up_ready → completed.",
      input: z.object({ processus_id: id("Processus Ecoflux à faire avancer") }).strict(),
      run: async (ctx, i) => {
        const order = ["draft", "clarifying", "reengineering", "round_up_ready", "completed"];
        const { data: p, error } = await ctx.db.from("eco_processes").select("id,title,status").eq("user_id", ctx.userId).eq("id", i.processus_id).maybeSingle();
        fail(error);
        if (!p) throw new Error("Processus introuvable.");
        const next = order[order.indexOf(p.status) + 1];
        if (!next) throw new Error("Processus déjà terminé.");
        fail((await ctx.db.from("eco_processes").update({ status: next }).eq("id", p.id).eq("user_id", ctx.userId)).error);
        return { id: p.id, name: p.title, ancien_statut: p.status, statut: next, open: "/ecoflux" };
      },
    },
  },
});
