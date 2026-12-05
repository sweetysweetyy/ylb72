import { z } from "zod";
import type { Action } from "@/lib/assistant-apps.server";
import { executeToolOnce } from '@/lib/tool-execution.server';

const name = z.string().trim().min(1).max(200);
const list = (table: string, columns: string, open: string): Action => ({
  description: `Lire les données Mailcraft (${table}), avec recherche facultative.`,
  input: z.object({ recherche: z.string().optional(), limite: z.number().int().min(1).max(50).optional() }),
  run: async ({ db, userId }, input) => {
    let query = db.from(table).select(columns).eq("user_id", userId);
    if (input.recherche?.trim()) {
      const field = table === "guny_contacts" ? "email" : "name";
      query = query.ilike(field, `%${input.recherche.replace(/[%_]/g, " ").trim()}%`);
    }
    const { data, error } = await query.order("created_at", { ascending: false }).limit(input.limite ?? 20);
    if (error) throw new Error(error.message);
    return { items: data ?? [], open };
  },
});

export const gunyActions: Record<string, Action> = {
  lire_contacts: list("guny_contacts", "id,email,prenom,nom,entreprise,created_at", "/guny/contacts"),
  lire_listes: list("guny_contact_lists", "id,name,description,created_at", "/guny/lists"),
  lire_modeles: list("guny_templates", "id,name,description,validated,updated_at", "/guny/dashboard"),
  lire_campagnes: list("guny_campaigns", "id,name,subject,status,sent_count,failed_count,scheduled_at,sent_at", "/guny/dashboard"),
  lire_diffusions: list("guny_diffusion_workflows", "id,name,status,created_at", "/guny/diffusion"),
  creer_contact: {
    description: "Créer un contact Mailcraft, sans envoyer d’email.",
    input: z.object({ email: z.string().trim().email().describe('Adresse email du contact.'), prenom: name.optional().describe('Prénom ; absent : non renseigné.'), nom: name.optional().describe('Nom ; absent : non renseigné.'), entreprise: name.optional().describe('Entreprise ; absent : non renseignée.') }).strict(),
    run: async ({ db, userId }, input) => executeToolOnce(userId, 'guny__creer_contact', input, async () => {
      const { data, error } = await db.from("guny_contacts").insert({ ...input, user_id: userId }).select("id,email").single();
      if (error || !data) throw new Error(error?.message ?? "Contact non enregistré.");
      return { ...data, open: "/guny/contacts" };
    }),
  },
  creer_liste: {
    description: "Créer une liste de contacts Mailcraft vide.",
    input: z.object({ name: name.describe('Nom de la liste.'), description: z.string().max(4000).optional().describe('Description ; absent : non renseignée.') }).strict(),
    run: async ({ db, userId }, input) => executeToolOnce(userId, 'guny__creer_liste', input, async () => {
      const { data, error } = await db.from("guny_contact_lists").insert({ ...input, user_id: userId }).select("id,name").single();
      if (error || !data) throw new Error(error?.message ?? "Liste non enregistrée.");
      return { ...data, open: "/guny/lists" };
    }),
  },
  creer_campagne: {
    description: "Préparer une campagne Mailcraft en brouillon uniquement, sans destinataires ni envoi.",
    input: z.object({ name: name.describe('Nom de la campagne.'), subject: z.string().trim().min(1).max(300).describe('Objet de l’email à préparer en brouillon.') }).strict(),
    run: async ({ db, userId }, input) => executeToolOnce(userId, 'guny__creer_campagne', input, async () => {
      const { data, error } = await db.from("guny_campaigns").insert({ name: input.name, subject: input.subject, user_id: userId, status: "draft", campaign_type: "standard", recipients: [] }).select("id,name").single();
      if (error || !data) throw new Error(error?.message ?? "Campagne non enregistrée.");
      return { ...data, envoye: false, open: `/guny/campaign/${data.id}` };
    }),
  },
};

export const gunyCrossActions: Record<string, Action> = {
  generer_modele_email: {
    description: "Créer un modèle d’email Mailcraft avec l’IA du Laboratoire, à partir d’un brief ou d’une synthèse. Sans validation ni envoi automatique.",
    input: z.object({ name: name.describe("Nom du modèle Mailcraft à créer"), instruction: z.string().trim().min(3).max(4000).describe("Brief de rédaction et de mise en page du modèle") }).strict(),
    run: async ({ db, userId }, input) => {
      const { resolveGunyAiModel } = await import("./ai-model.server");
      const { runDesignModel } = await import("./ai.server");
      const { saveGeneratedDesign } = await import("./template-generation.server");
      const model = await resolveGunyAiModel(db, userId);
      const result = await runDesignModel({ model, prompt: input.instruction });
      if (!result.design) throw new Error(result.error ?? "Génération impossible.");
      const { data, error } = await db.from("guny_templates").insert({ user_id: userId, name: input.name, prompt: input.instruction, validated: false }).select("id,name").single();
      if (error || !data) throw new Error(error?.message ?? "Modèle non enregistré.");
      await saveGeneratedDesign(db, userId, { templateId: data.id }, result.design, input.instruction, model);
      return { ...data, envoye: false, open: `/guny/studio/${data.id}` };
    },
  },
};