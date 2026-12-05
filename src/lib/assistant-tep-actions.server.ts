import { z } from "zod";
import type { Action, Ctx } from "./assistant-apps.server";

/* TEP actions for Mackenzy and Smart Teams: projects, boards, sub-boards and items inside each board type. */
const TYPES = ["postit", "schema", "probleme", "recrutement", "prospection", "contenu", "planification", "equipes", "dossier"] as const;
const PATHS: Record<string, string | null> = { postit: "/tep/postit", schema: "/tep/tableau", probleme: "/tep/probleme", recrutement: "/tep/recrutement", prospection: "/tep/prospection", contenu: "/tep/contenu", planification: "/tep/planification", equipes: "/tep/equipes", dossier: null };
const norm = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
type P = { id: string; title: string; board_type: string; parent_board_id: string | null; ref_id: string | null };
const url = (p: P) => p.board_type === "schema" ? (p.ref_id ? `/tep/tableau/${p.ref_id}` : "/tep/tableau") : PATHS[p.board_type] ? `${PATHS[p.board_type]}?project=${p.id}` : `/tep/projets/${p.id}`;

async function allProjects({ db }: Ctx) {
  const { data, error } = await db.from("tep_projects").select("id,title,board_type,parent_board_id,ref_id").order("created_at");
  if (error) throw new Error(error.message);
  return (data ?? []) as P[];
}
/** Find a board by id or (approximate) title, optionally restricted to a type. */
async function findBoard(ctx: Ctx, ref: string, type?: string) {
  const list = (await allProjects(ctx)).filter((p) => !type || p.board_type === type);
  const want = norm(ref);
  const hit = list.find((p) => p.id === ref) ?? list.find((p) => norm(p.title) === want) ?? list.find((p) => norm(p.title).includes(want));
  if (!hit) throw new Error(`Tableau${type ? " " + type : ""} « ${ref} » introuvable. Disponibles : ${list.map((p) => p.title).join(", ") || "aucun"}.`);
  return hit;
}
async function ins(ctx: Ctx, table: string, row: Record<string, unknown>, cols = "id") {
  const { data, error } = await ctx.db.from(table).insert({ user_id: ctx.userId, ...row }).select(cols).single();
  if (error) throw new Error(error.message);
  return data as unknown as Record<string, unknown>;
}
async function count(ctx: Ctx, table: string, col: string, val: string) {
  const { count: n } = await ctx.db.from(table).select("id", { count: "exact", head: true }).eq(col, val);
  return n ?? 0;
}
const pos = (n: number) => ({ x: 60 + (n % 4) * 280, y: 60 + Math.floor(n / 4) * 240 });
const board = z.string().trim().min(1).max(200).describe("Nom ou id du tableau TEP");
const o = (d: string, max = 5000) => z.string().trim().max(max).optional().describe(d);
const t = (d: string, max = 200) => z.string().trim().min(1).max(max).describe(d);

async function createBoard(ctx: Ctx, title: string, type: string, parentId: string | null) {
  let ref_id: string | null = null;
  if (type === "schema") ref_id = String((await ins(ctx, "tep_sketch_boards", { title })).id);
  const p = (await ins(ctx, "tep_projects", { title: title.slice(0, 200), board_type: type, parent_board_id: parentId, ref_id }, "id,title,board_type,parent_board_id,ref_id")) as unknown as P;
  return { ...p, open: url(p) };
}

export const tepActions: Record<string, Action> = {
  lire_arborescence: {
    description: "Lire tous les projets, tableaux et sous-tableaux TEP (arborescence avec type et parent).",
    input: z.object({}).strict(),
    run: async (ctx) => ({ tableaux: (await allProjects(ctx)).map((p) => ({ ...p, url: url(p) })), types: TYPES, open: "/tep" }),
  },
  creer_projet: {
    description: "Créer un projet TEP (dossier racine qui contient des tableaux).",
    input: z.object({ titre: t("Titre du projet") }).strict(),
    run: (ctx, i) => createBoard(ctx, i.titre, "dossier", null),
  },
  creer_tableau: {
    description: `Créer un tableau ou un sous-tableau TEP. type = ${TYPES.join(" | ")}. parent = nom/id du projet ou tableau parent (vide = racine).`,
    input: z.object({ titre: t("Titre du tableau"), type: z.enum(TYPES).describe("Type de tableau"), parent: o("Nom ou id du projet/tableau parent (vide = racine)", 200) }).strict(),
    run: async (ctx, i) => createBoard(ctx, i.titre, i.type, i.parent ? (await findBoard(ctx, i.parent)).id : null),
  },
  renommer_tableau: {
    description: "Renommer un projet ou tableau TEP.",
    input: z.object({ tableau: board, nouveau_titre: t("Nouveau titre") }).strict(),
    run: async (ctx, i) => {
      const p = await findBoard(ctx, i.tableau);
      const { error } = await ctx.db.from("tep_projects").update({ title: i.nouveau_titre.slice(0, 200) }).eq("id", p.id);
      if (error) throw new Error(error.message);
      return { id: p.id, open: url(p) };
    },
  },
  deplacer_tableau: {
    description: "Déplacer un tableau TEP sous un autre parent (parent vide = racine).",
    input: z.object({ tableau: board, parent: o("Nom ou id du nouveau parent (vide = racine)", 200) }).strict(),
    run: async (ctx, i) => {
      const p = await findBoard(ctx, i.tableau);
      const parent = i.parent ? (await findBoard(ctx, i.parent)).id : null;
      if (parent === p.id) throw new Error("Un tableau ne peut pas être son propre parent.");
      const { error } = await ctx.db.from("tep_projects").update({ parent_board_id: parent }).eq("id", p.id);
      if (error) throw new Error(error.message);
      return { id: p.id, open: url(p) };
    },
  },
  lire_tableau: {
    description: "Lire le contenu d'un tableau TEP (éléments selon son type).",
    input: z.object({ tableau: board }).strict(),
    run: async (ctx, i) => {
      const p = await findBoard(ctx, i.tableau);
      const q = (t: string, c: string, col = "project_id", v = p.id) => ctx.db.from(t).select(c).eq(col, v).limit(100);
      let items: unknown = null;
      if (p.board_type === "postit") items = (await q("tep_board_items", "id,kind,content,done,due_at")).data;
      else if (p.board_type === "recrutement") items = (await q("tep_cards", "id,type,title,body,parent_id")).data;
      else if (p.board_type === "prospection") items = (await q("tep_notes", "id,type,title,content,status")).data;
      else if (p.board_type === "planification") items = (await q("tep_stickies", "id,day,kind,title,content,start_time,done")).data;
      else if (p.board_type === "schema" && p.ref_id) items = (await ctx.db.from("tep_sketch_boards").select("title,notes").eq("id", p.ref_id).maybeSingle()).data;
      else if (p.board_type === "probleme") {
        const b = (await q("tep_boards", "id,problem,progress")).data as { id: string }[] | null;
        items = { tableaux: b, bulles: b?.[0] ? (await q("tep_bubbles", "id,kind,title,content,status,done", "board_id", b[0].id)).data : [] };
      } else if (p.board_type === "contenu") {
        const b = (await q("tep_content_boards", "id,name")).data as { id: string }[] | null;
        items = b?.[0] ? (await q("tep_content_notes", "id,kind,title,body,network,status,scheduled_at", "board_id", b[0].id)).data : [];
      } else if (p.board_type === "equipes") {
        items = { equipes: (await q("tep_teams", "id,name,department,mission")).data, agents: (await q("tep_agents", "id,name,role,team_id")).data };
      } else items = (await allProjects(ctx)).filter((c) => c.parent_board_id === p.id);
      return { tableau: p, elements: items, open: url(p) };
    },
  },
  ajouter_postit: {
    description: "Ajouter un élément à un tableau Post-it TEP. kind = note | task | event | ai. due_at ISO facultatif.",
    input: z.object({ tableau: board, kind: z.enum(["note", "task", "event", "ai"]).describe("Type d'élément"), contenu: t("Texte du post-it", 5000), due_at: o("Échéance ISO 8601", 40) }).strict(),
    run: async (ctx, i) => {
      const p = await findBoard(ctx, i.tableau, "postit");
      const color = { note: "yellow", task: "mint", event: "sky", ai: "lilac" }[i.kind as "note"];
      const r = await ins(ctx, "tep_board_items", { project_id: p.id, kind: i.kind, color, content: i.contenu, due_at: i.due_at ?? null, ...pos(await count(ctx, "tep_board_items", "project_id", p.id)) });
      return { ...r, open: url(p) };
    },
  },
  ajouter_bulle_probleme: {
    description: "Ajouter une bulle à un tableau « Résoudre un problème ». kind = agent | decompose | assumptions | plan | critic | decision | action | note. probleme = énoncé (utilisé si le tableau n'en a pas encore).",
    input: z.object({ tableau: board, kind: z.enum(["agent", "decompose", "assumptions", "plan", "critic", "decision", "action", "note"]).describe("Type de bulle"), titre: t("Titre de la bulle"), contenu: o("Contenu de la bulle"), probleme: o("Énoncé du problème si le tableau n'en a pas", 2000) }).strict(),
    run: async (ctx, i) => {
      const p = await findBoard(ctx, i.tableau, "probleme");
      const { data: b } = await ctx.db.from("tep_boards").select("id").eq("project_id", p.id).limit(1).maybeSingle();
      const boardId = b ? (b as { id: string }).id : String((await ins(ctx, "tep_boards", { project_id: p.id, title: p.title, problem: i.probleme ?? p.title })).id);
      const r = await ins(ctx, "tep_bubbles", { board_id: boardId, kind: i.kind, title: i.titre, content: i.contenu ?? "", ...pos(await count(ctx, "tep_bubbles", "board_id", boardId)) });
      return { ...r, open: url(p) };
    },
  },
  ajouter_carte_recrutement: {
    description: "Ajouter une carte à un tableau Recrutement. type = job | candidate | pool | note | task | ai. relier_a = titre d'une carte existante à relier (facultatif).",
    input: z.object({ tableau: board, type: z.enum(["job", "candidate", "pool", "note", "task", "ai"]).describe("Type de carte"), titre: t("Titre de la carte"), description: o("Description de la carte"), relier_a: o("Titre d'une carte existante à relier", 200) }).strict(),
    run: async (ctx, i) => {
      const p = await findBoard(ctx, i.tableau, "recrutement");
      const r = await ins(ctx, "tep_cards", { project_id: p.id, type: i.type, title: i.titre, body: i.description ?? "", ...pos(await count(ctx, "tep_cards", "project_id", p.id)) });
      if (i.relier_a) {
        const { data: t } = await ctx.db.from("tep_cards").select("id").eq("project_id", p.id).ilike("title", i.relier_a).limit(1).maybeSingle();
        if (t) await ins(ctx, "tep_links", { project_id: p.id, source_id: (t as { id: string }).id, target_id: r.id });
      }
      return { ...r, open: url(p) };
    },
  },
  ajouter_note_prospection: {
    description: "Ajouter une note à un tableau Prospection. type = search | company | note | task | email | script | qualif | reminder.",
    input: z.object({ tableau: board, type: z.enum(["search", "company", "note", "task", "email", "script", "qualif", "reminder"]).describe("Type de note"), titre: t("Titre de la note"), contenu: o("Contenu de la note") }).strict(),
    run: async (ctx, i) => {
      const p = await findBoard(ctx, i.tableau, "prospection");
      const r = await ins(ctx, "tep_notes", { project_id: p.id, type: i.type, title: i.titre, content: i.contenu ?? "", ...pos(await count(ctx, "tep_notes", "project_id", p.id)) });
      return { ...r, open: url(p) };
    },
  },
  modifier_statut_prospection: {
    description: "Changer le statut d'une note de Prospection (par titre).",
    input: z.object({ tableau: board, titre: t("Titre de la note de prospection"), statut: t("Nouveau statut", 60) }).strict(),
    run: async (ctx, i) => {
      const p = await findBoard(ctx, i.tableau, "prospection");
      const { data, error } = await ctx.db.from("tep_notes").update({ status: i.statut }).eq("project_id", p.id).ilike("title", i.titre).select("id");
      if (error) throw new Error(error.message);
      if (!data?.length) throw new Error(`Note « ${i.titre} » introuvable.`);
      return { modifiees: data.length, open: url(p) };
    },
  },
  ajouter_contenu: {
    description: "Ajouter une idée/publication à un tableau Création de contenu. network = linkedin, instagram… ; scheduled_at ISO facultatif.",
    input: z.object({ tableau: board, titre: t("Titre de l'idée ou publication"), texte: o("Texte de la publication", 10000), network: o("Réseau : linkedin, instagram…", 40), hashtags: o("Hashtags", 500), scheduled_at: o("Date de publication ISO 8601", 40) }).strict(),
    run: async (ctx, i) => {
      const p = await findBoard(ctx, i.tableau, "contenu");
      const { data: b } = await ctx.db.from("tep_content_boards").select("id").eq("project_id", p.id).limit(1).maybeSingle();
      const boardId = b ? (b as { id: string }).id : String((await ins(ctx, "tep_content_boards", { project_id: p.id, name: p.title })).id);
      const r = await ins(ctx, "tep_content_notes", { board_id: boardId, kind: "post", title: i.titre, body: i.texte ?? "", caption: i.texte ?? "", network: i.network ?? null, hashtags: i.hashtags ?? null, scheduled_at: i.scheduled_at ?? null, ...pos(await count(ctx, "tep_content_notes", "board_id", boardId)) });
      return { ...r, open: url(p) };
    },
  },
  ajouter_planification: {
    description: "Ajouter un post-it à un tableau Planification d'un projet. kind = task | appointment | email | smart ; jour AAAA-MM-JJ ; heure HH:MM facultative.",
    input: z.object({ tableau: board, jour: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("Jour AAAA-MM-JJ"), kind: z.enum(["task", "appointment", "email", "smart"]).describe("Type de post-it"), titre: t("Titre du post-it"), contenu: o("Contenu"), heure: o("Heure HH:MM", 5), email_to: z.string().email().optional().describe("Destinataire si kind = email") }).strict(),
    run: async (ctx, i) => {
      const p = await findBoard(ctx, i.tableau, "planification");
      const n = await count(ctx, "tep_stickies", "project_id", p.id);
      const r = await ins(ctx, "tep_stickies", { project_id: p.id, day: i.jour, kind: i.kind, title: i.titre, content: i.contenu ?? "", start_time: i.heure ?? null, email_to: i.email_to ?? null, ...pos(n) });
      return { ...r, open: `/tep/planification/jour/${i.jour}?project=${p.id}` };
    },
  },
  ajouter_note_schema: {
    description: "Ajouter du texte aux notes d'un Tableau schéma.",
    input: z.object({ tableau: board, texte: t("Texte ajouté aux notes du schéma", 10000) }).strict(),
    run: async (ctx, i) => {
      const p = await findBoard(ctx, i.tableau, "schema");
      if (!p.ref_id) throw new Error("Ce tableau schéma n'a pas de dessin associé.");
      const { data } = await ctx.db.from("tep_sketch_boards").select("notes").eq("id", p.ref_id).maybeSingle();
      const prev = String((data as { notes?: string } | null)?.notes ?? "");
      const { error } = await ctx.db.from("tep_sketch_boards").update({ notes: prev ? `${prev}\n${i.texte}` : i.texte }).eq("id", p.ref_id);
      if (error) throw new Error(error.message);
      return { id: p.ref_id, open: url(p) };
    },
  },
  creer_equipe_tep: {
    description: "Créer une équipe d'agents dans un tableau Équipes IA TEP.",
    input: z.object({ tableau: board, nom: t("Nom de l'équipe"), departement: t("Département", 100), mission: o("Mission de l'équipe", 2000) }).strict(),
    run: async (ctx, i) => {
      const p = await findBoard(ctx, i.tableau, "equipes");
      const r = await ins(ctx, "tep_teams", { project_id: p.id, name: i.nom, department: i.departement, mission: i.mission ?? "" });
      return { ...r, open: url(p) };
    },
  },
  ajouter_agent_tep: {
    description: "Ajouter un agent IA à une équipe d'un tableau Équipes IA TEP (equipe = nom).",
    input: z.object({ tableau: board, equipe: t("Nom de l'équipe"), nom: t("Nom de l'agent"), role: t("Rôle de l'agent"), consignes: o("Consignes système de l'agent", 10000) }).strict(),
    run: async (ctx, i) => {
      const p = await findBoard(ctx, i.tableau, "equipes");
      const { data: teams } = await ctx.db.from("tep_teams").select("id,name,department").eq("project_id", p.id);
      const t = ((teams ?? []) as { id: string; name: string; department: string }[]).find((x) => norm(x.name).includes(norm(i.equipe)));
      if (!t) throw new Error(`Équipe « ${i.equipe} » introuvable dans ce tableau.`);
      const r = await ins(ctx, "tep_agents", { project_id: p.id, team_id: t.id, department: t.department, name: i.nom, role: i.role, system_prompt: i.consignes ?? "" });
      return { ...r, open: url(p) };
    },
  },
};
