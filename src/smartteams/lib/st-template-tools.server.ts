import type { Discovery, Analysis } from "@/kooky/lib/kooky-ai.server";
import { z } from "zod";
import type { Ctx } from "@/lib/assistant-apps.server";
import type { ProfessionalConfig } from "./autonomy";
import { isOverdueInvoice } from "./st-template-policy";

const slides = z.object({ title: z.string().min(2).max(120), slides: z.array(z.object({ headline: z.string().min(1).max(150), body: z.string().min(1).max(800), visual: z.string().min(1).max(500) })).length(5) });
export const templateTools = [
  { name: "sttemplates__sourcer", app: "sttemplates", action: "sourcer", description: "Recherche réelle KOOKY sur la cible configurée, avec qualification et coordonnées vérifiées. Une entreprise par passage, aucune écriture Odoo.", kind: "write" as const, parameters: { type: "object", properties: {}, required: [] } },
  { name: "sttemplates__factures_retard", app: "sttemplates", action: "factures_retard", description: "Lire les factures SkyVente réellement échues, non réglées, selon le seuil et le fuseau configurés. Au maximum deux factures à relancer.", kind: "read" as const, parameters: { type: "object", properties: {}, required: [] } },
  { name: "sttemplates__carrousel", app: "sttemplates", action: "carrousel", description: "Enregistrer un carrousel Coussel complet de cinq slides pour validation humaine, sans images ni publication.", kind: "draft" as const,
    parameters: { type: "object", properties: { title: { type: "string" }, slides: { type: "array", minItems: 5, maxItems: 5, items: { type: "object", properties: { headline: { type: "string" }, body: { type: "string" }, visual: { type: "string" } }, required: ["headline", "body", "visual"] } } }, required: ["title", "slides"] } },
];
const check = (error: { message: string } | null) => { if (error) throw new Error(error.message); };
export async function runTemplateTool(ctx: Ctx, config: ProfessionalConfig, name: string, args: Record<string, unknown>) {
  const meta = config.template; if (!meta) throw new Error("Configuration de modèle absente.");
  if (name === "sttemplates__sourcer") {
    if (meta.id !== "prospection-b2b") throw new Error("Sourcing non autorisé.");
    const { resolveAppAiModel } = await import("@/lib/ai-models.server");
    const { kookyCall, parseJson, discoverySchema, DISCOVERY_INSTRUCTIONS, analysisSchema, ANALYSIS_INSTRUCTIONS } = await import("@/kooky/lib/kooky-ai.server");
    const apiKey = process.env["LOVABLE_API_KEY"]; if (!apiKey) throw new Error("Lovable AI n'est pas configuré.");
    const model = await resolveAppAiModel(ctx.db, ctx.userId, "kooky");
    const known = await ctx.db.from("ky_leads").select("company_name").eq("user_id", ctx.userId).limit(150); check(known.error);
    const raw = await kookyCall({ apiKey, model, instructions: DISCOVERY_INSTRUCTIONS, input: `Cible : ${meta.values["cible"]}. Trouve une seule entreprise réelle. Exclure : ${(known.data ?? []).map(x => x.company_name).join(", ")}`, effort: "medium", schema: discoverySchema, webSearch: true });
    const company = parseJson<Discovery>(raw).companies?.[0]; if (!company) return { prospects: [], message: "Aucune entreprise nouvelle vérifiée." };
    if ((known.data ?? []).some(x => x.company_name.toLowerCase() === company.name.toLowerCase())) return { prospects: [], message: "Entreprise déjà connue." };
    const detail = parseJson<Analysis>(await kookyCall({ apiKey, model, instructions: ANALYSIS_INSTRUCTIONS, input: `Entreprise réelle : ${company.name}. Site : ${company.website ?? "non vérifié"}. Cible : ${meta.values["cible"]}. Vérifie l'adresse email dans les sources; null si introuvable.`, effort: "medium", schema: analysisSchema, webSearch: true }));
    const search = await ctx.db.from("ky_lead_searches").insert({ user_id: ctx.userId, sector: meta.values["cible"], brief: "Smart Teams — modèle de prospection", target_count: 1, status: "done" }).select("id").single(); check(search.error); if (!search.data) throw new Error("Recherche KOOKY non enregistrée.");
    const email = z.string().email().safeParse(detail.email);
    const lead = await ctx.db.from("ky_leads").insert({ user_id: ctx.userId, search_id: search.data.id, company_name: company.name, sector: meta.values["cible"], website: company.website, city: company.city, country: company.country, summary: detail.summary ?? company.reason, email: email.success ? email.data : null, phone: detail.phone ?? null, status: "analyzed", analysis: detail }).select("id,company_name,email,website,summary").single(); check(lead.error);
    return { prospects: [lead.data], open: "/kooky" };
  }
  if (name === "sttemplates__factures_retard") {
    if (meta.id !== "factures-impayees") throw new Error("Audit non autorisé.");
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: config.timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    const threshold = Number(meta.values["seuil_jours"]);
    const cutoff = new Date(Date.parse(`${today}T00:00:00Z`) - threshold * 86400000).toISOString().slice(0, 10);
    const result = await ctx.db.from("sv_documents").select("id,type,status,number,client,total_ttc,due_date").eq("user_id", ctx.userId).eq("type", "invoice").in("status", ["final", "sent"]).lte("due_date", cutoff).order("due_date").limit(2); check(result.error);
    return { factures: (result.data ?? []).filter(x => isOverdueInvoice(x, threshold, today)), seuil_jours: threshold, date_locale: today, open: "/skyvente" };
  }
  if (name === "sttemplates__carrousel") {
    if (meta.id !== "studio-editorial") throw new Error("Carrousel non autorisé.");
    const data = slides.parse(args);
    const carousel = await ctx.db.from("csl_carousels").insert({ user_id: ctx.userId, title: data.title, topic: meta.values["theme"], idea: data.title, status: "planned", settings: { language: "Français", tone: "Professionnel", stroke: "Feutre griffonné", palette: "Terre & crème", audience: "Public professionnel" } }).select("id").single(); check(carousel.error); if (!carousel.data) throw new Error("Carrousel non enregistré.");
    check((await ctx.db.from("csl_slides").insert(data.slides.map((slide, i) => ({ user_id: ctx.userId, carousel_id: carousel.data.id, position: i + 1, role: ["Accroche", "Problème", "Explication", "Exemple", "Conclusion"][i], headline: slide.headline, body: slide.body, visual_prompt: slide.visual, status: "pending" })))).error);
    return { id: carousel.data.id, title: data.title, slides: 5, open: "/coussel", images_generees: false };
  }
  throw new Error("Outil de modèle inconnu.");
}
