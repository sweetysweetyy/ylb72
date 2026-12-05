import { z } from "zod";
import type { Action, Ctx } from "./assistant-apps.server";
import { owned } from "./automation-sources.server";
import { computeTotals as saleTotals } from "@/skyvente/lib/calc";
import { computeTotals as purchaseTotals, nextNumber, prefixFor } from "@/skyachat/lib/doc";
import type { Settings } from "@/skyvente/lib/types";

const id = z.string().uuid();
const text = z.string().trim().min(1).max(4000);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v => !Number.isNaN(Date.parse(v)), "Date invalide");
export const documentInput = z.object({
  type: z.enum(["quote", "order", "invoice", "delivery"]), contact_id: id, title: text.optional(),
  issue_date: date, due_date: date.optional(), notes: text.optional(), discount: z.number().finite().min(0).max(100).default(0),
  items: z.array(z.object({ name: text, description: z.string().max(4000).default(""), quantity: z.number().finite().positive(), unit_price: z.number().finite().nonnegative(), vat_rate: z.number().finite().min(0).max(100), discount: z.number().finite().min(0).max(100).default(0), unit: z.string().max(30).default("u"), kind: z.enum(["bien", "service"]).default("service") })).min(1).max(100),
});
function check(error: { message: string } | null) { if (error) throw new Error(error.message); }
const str = (v: unknown) => typeof v === "string" ? v : "";

export async function createCommerceDocument(ctx: Ctx, app: "skyvente" | "skyachat", i: z.infer<typeof documentInput>) {
  const purchase = app === "skyachat";
  const contact = await owned(ctx, purchase ? "sa_contacts" : "sv_contacts", i.contact_id);
  if (i.due_date && i.due_date < i.issue_date) throw new Error("L'échéance doit suivre la date du document.");
  const items = i.items.map(l => ({ ...l, id: crypto.randomUUID(), reference: "" }));
  const base = { user_id: ctx.userId, type: i.type, title: i.title ?? null, status: "draft", contact_id: i.contact_id, items, issue_date: i.issue_date, due_date: i.due_date ?? null, notes: i.notes ?? "" };
  let row: Record<string, unknown>;
  if (purchase) {
    const { data: settings, error: settingsError } = await ctx.db.from("sa_settings").select("*").eq("user_id", ctx.userId).maybeSingle(); check(settingsError);
    const { data: existing, error } = await ctx.db.from("sa_documents").select("number").eq("user_id", ctx.userId).eq("type", i.type); check(error);
    const totals = purchaseTotals(items, i.discount, 0);
    row = { ...base, number: nextNumber(prefixFor(i.type, settings), Number(i.issue_date.slice(0, 4)), (existing ?? []).map(d => str(d.number))),
      contact: { company: str(contact.company), contact_name: str(contact.contact_name), email: str(contact.email), phone: str(contact.phone), address: str(contact.address), zip: str(contact.zip), city: str(contact.city), country: str(contact.country), siret: str(contact.siret), vat_number: str(contact.vat_number) },
      discount_percent: i.discount, total_ht: totals.ht, total_vat: totals.vat, total_ttc: totals.ttc, currency: settings?.currency ?? "EUR", payment_terms: settings?.default_payment_terms ?? "30 jours" };
  } else {
    const { data: settings, error } = await ctx.db.from("sv_settings").select("data").eq("user_id", ctx.userId).maybeSingle(); check(error);
    const config = settings?.data as Partial<Settings> | null;
    const layout = config?.layouts?.[i.type];
    const totals = saleTotals(items, i.discount, config?.company?.vat_exempt ?? false);
    // Fiscal numbering is reserved for the native finalization RPC, never assigned to a draft invoice.
    let number: string | null = null;
    if (i.type !== "invoice") {
      const numbered = await ctx.db.rpc("sv_next_doc_number", { p_type: i.type }); check(numbered.error);
      number = str(numbered.data);
      if (!number) throw new Error("Numérotation du document impossible.");
    }
    row = { ...base, number, client: { name: str(contact.company) || [contact.first_name, contact.last_name].filter(Boolean).join(" "), contact_name: [contact.first_name, contact.last_name].filter(Boolean).join(" "), email: str(contact.email), phone: str(contact.phone), address: str(contact.address), zip: str(contact.zip), city: str(contact.city), country: str(contact.country), siret: str(contact.siret), vat_number: str(contact.vat_number) },
      intro: layout?.intro ?? "", terms: layout?.terms ?? "", global_discount: i.discount, total_ht: totals.total_ht, total_vat: totals.total_vat, total_ttc: totals.total_ttc, history: [{ at: new Date().toISOString(), label: "Brouillon créé par un agent" }] };
  }
  const { data, error } = await ctx.db.from(purchase ? "sa_documents" : "sv_documents").insert(row).select("id,number,status,total_ht,total_vat,total_ttc").single(); check(error);
  if (!data) throw new Error("Document non créé.");
  return { ...data, open: `/${app}/documents/${data.id}` };
}

const commerce = (app: "skyvente" | "skyachat"): Action => ({
  description: `Créer réellement un devis, une commande, une facture ou une réception ${app} en BROUILLON avec contact existant, lignes et totaux natifs. Aucun envoi ni validation fiscale.`,
  input: documentInput,
  run: (ctx, i) => createCommerceDocument(ctx, app, i),
});
const transmission = (action: "sfPrepare" | "sfConfirm" | "sfRefresh" | "sfInbound" | "sfImportInbound", input: Action["input"], description: string): Action => ({
  description, input,
  run: async (ctx, i) => {
    const core = await import("@/skyfacturation/lib/gateway-workflow.server");
    const context = { supabase: ctx.db, userId: ctx.userId };
    let out;
    if (action === "sfPrepare") out = await core.sfPrepareCore({ context, data: i });
    else if (action === "sfConfirm") {
      if (!i.confirmed) throw new Error("L'envoi doit être explicitement autorisé.");
      out = await core.sfConfirmCore({ context, data: i });
    } else if (action === "sfRefresh") out = await core.sfRefreshCore({ context, data: i });
    else if (action === "sfInbound") out = await core.sfInboundCore({ context });
    else {
      if (!i.confirmed) throw new Error("L'import doit être explicitement autorisé.");
      out = await core.sfImportInboundCore({ context, data: i });
    }
    if (out && "ok" in out && !out.ok) throw new Error(out.message);
    if (out && "error" in out && out.error) throw new Error(out.error);
    return { ...out, open: "/skyfacturation" };
  },
});
export const commerceActions: Record<string, Record<string, Action>> = {
  skyvente: { creer_document: commerce("skyvente") },
  skyachat: {
    creer_document: commerce("skyachat"),
    lire_fournisseurs: {
      description: "Lire les fournisseurs SkyAchat pour choisir le contact_id d'un document.", input: z.object({}),
      run: async ctx => {
        const { data, error } = await ctx.db.from("sa_contacts").select("id,company,contact_name,email,kind").eq("user_id", ctx.userId).in("kind", ["fournisseur", "both"]).limit(100); check(error);
        return { contacts: data, open: "/skyachat/contacts" };
      },
    },
  },
  skyfacturation: {
    lire_transmissions: {
      description: "Lire les transmissions réelles Odoo/Peppol et leurs erreurs dans votre compte.", input: z.object({ limite: z.number().int().min(1).max(100).default(30) }),
      run: async (ctx, i) => {
        const { data, error } = await ctx.db.from("sf_transmissions").select("id,source_app,source_doc_id,source_doc_ref,direction,status,odoo_move_id,odoo_name,peppol_status,error_log,updated_at").eq("user_id", ctx.userId).order("created_at", { ascending: false }).limit(i.limite); check(error);
        return { transmissions: data, open: "/skyfacturation" };
      },
    },
    preparer_transmission: transmission("sfPrepare", z.object({ source_app: z.enum(["skyvente", "skyachat"]), doc_id: id }), "Préparer une transmission Odoo/Peppol depuis une facture ou un avoir existant. Une facture SkyVente doit être validée. Aucun envoi à cette étape."),
    envoyer_transmission: transmission("sfConfirm", z.object({ id, confirmed: z.boolean() }), "Créer et comptabiliser réellement la facture dans Odoo et utiliser l'envoi Peppol natif selon les réglages, uniquement après autorisation explicite. Ne jamais relancer un envoi incertain."),
    actualiser_transmission: transmission("sfRefresh", z.object({ id }), "Relire le statut réel d'acheminement Peppol dans Odoo et actualiser la transmission."),
    lire_receptions: transmission("sfInbound", z.object({}), "Lire les factures fournisseurs réellement reçues dans Odoo et indiquer celles déjà importées."),
    importer_reception: transmission("sfImportInbound", z.object({ move_id: z.number().int().positive(), confirmed: z.boolean() }), "Importer une vraie facture fournisseur Odoo dans SkyAchat après autorisation explicite, via la passerelle native anti-doublon."),
  },
};
