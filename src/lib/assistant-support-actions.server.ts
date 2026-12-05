import { z } from "zod";
import { ACTION_BASE_CLIENT, hardenToolGroup } from "./cross-app-rules.server";
import type { Action, Ctx } from "./assistant-apps.server";

const id = z.string().uuid().describe("Identifiant de votre agent PulseSupport autorisé.");
const partnerId = z.number().int().positive().describe("Identifiant du client accessible dans votre connexion Odoo.");
const text = z.string().trim().min(1).max(4000);
const input = { agent_id: id, partner_id: partnerId };

async function support(ctx: Ctx, agentId: string) {
  const { data: agent, error } = await ctx.db.from("pst_agents").select("id,ticket_model,sav_enabled,callback_enabled,callback_hours")
    .eq("owner_id", ctx.userId).eq("id", agentId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!agent) throw new Error("Agent PulseSupport introuvable dans votre compte.");
  const { data: conn, error: connectionError } = await ctx.db.from("odoo_connections").select("url,db,username,api_key").eq("user_id", ctx.userId).maybeSingle();
  if (connectionError) throw new Error(connectionError.message);
  if (!conn?.url) throw new Error("Configurez la connexion Odoo dans les paramètres du Laboratoire.");
  const { odooClient } = await import("@/pulsesupport/lib/odoo.server");
  const odoo = odooClient({ url: conn.url, db: conn.db, login: conn.username, apiKey: conn.api_key });
  return { agent, odoo };
}
async function customer(odoo: Awaited<ReturnType<typeof support>>["odoo"], id: number) {
  const rows = await odoo.call<{ id: number; name: string }[]>("res.partner", "search_read", [[["id", "=", id]]], { fields: ["id", "name"], limit: 1 });
  if (!rows.length) throw new Error("Client Odoo introuvable.");
}
function sav(agent: Awaited<ReturnType<typeof support>>["agent"]) {
  if (!agent.sav_enabled) throw new Error("Le SAV n'est pas activé pour cet agent PulseSupport.");
  if (!/^[a-z][a-z0-9_.]+$/.test(agent.ticket_model)) throw new Error("Modèle de tickets invalide.");
}
const directSupportActions: Record<string, Record<string, Action>> = {
  pulsesupport: {
    lire_agents: {
      description: "Lire vos agents PulseSupport et leurs réglages SAV/rappels.", input: z.object({}),
      run: async ctx => {
        const { data, error } = await ctx.db.from("pst_agents").select("id,name,company,sav_enabled,callback_enabled,callback_hours,ticket_model").eq("owner_id", ctx.userId);
        if (error) throw new Error(error.message);
        return { agents: data, open: "/pulsesupport/dashboard" };
      },
    },
    lire_appels: {
      description: "Lire vos appels PulseSupport, leurs transcriptions et les actions réellement réalisées.", input: z.object({ limite: z.number().int().min(1).max(50).default(20).describe("Nombre maximal d’appels à lire ; défaut 20.") }),
      run: async (ctx, i) => {
        const { data, error } = await ctx.db.from("pst_calls").select("id,agent_id,customer_name,partner_id,transcript,actions,ai_summary,outcome,created_at").eq("owner_id", ctx.userId).order("created_at", { ascending: false }).limit(i.limite);
        if (error) throw new Error(error.message);
        return { calls: data, open: "/pulsesupport/dashboard" };
      },
    },
    chercher_clients: {
      description: "Retrouver les clients Odoo par nom, email ou téléphone. Ne jamais choisir arbitrairement si plusieurs clients correspondent.", input: z.object({ agent_id: id, recherche: text.describe("Nom, e-mail ou téléphone du client à rechercher.") }),
      run: async (ctx, i) => {
        const { odoo } = await support(ctx, i.agent_id);
        const clients = await odoo.call("res.partner", "search_read", [["|", "|", ["name", "ilike", i.recherche], ["email", "ilike", i.recherche], ["phone", "ilike", i.recherche]]], { fields: ["id", "name", "email", "phone"], limit: 20 });
        return { clients, open: "/pulsesupport/dashboard" };
      },
    },
    lire_tickets: {
      description: "Lire les tickets SAV ouverts du client dans le modèle configuré pour votre agent PulseSupport.", input: z.object(input),
      run: async (ctx, i) => {
        const { agent, odoo } = await support(ctx, i.agent_id); sav(agent); await customer(odoo, i.partner_id);
        const tickets = await odoo.call(agent.ticket_model, "search_read", [[["partner_id", "child_of", i.partner_id], ["stage_id.fold", "=", false]]], { fields: ["id", "name", "stage_id", "description", "create_date"], limit: 30, order: "create_date desc" });
        return { tickets, open: "/pulsesupport/dashboard" };
      },
    },
    creer_ticket: {
      description: "Créer un vrai ticket SAV Odoo après autorisation explicite. Réutilise un ticket ouvert de même sujet; SAV doit être activé pour l'agent.",
      input: z.object({ ...input, subject: text.describe("Objet du ticket SAV à créer."), description: text.describe("Description du problème client."), confirmed: z.boolean().describe("Autorisation explicite de créer le ticket.") }),
      run: async (ctx, i) => {
        if (!i.confirmed) throw new Error("La création du ticket doit être explicitement autorisée.");
        const { agent, odoo } = await support(ctx, i.agent_id); sav(agent); await customer(odoo, i.partner_id);
        const existing = await odoo.call<{ id: number }[]>(agent.ticket_model, "search_read", [[["partner_id", "=", i.partner_id], ["name", "=", i.subject], ["stage_id.fold", "=", false]]], { fields: ["id"], limit: 1 });
        if (existing[0]) return { ticket_id: existing[0].id, deja_present: true, open: "/pulsesupport/dashboard" };
        const ticketId = await odoo.call<number>(agent.ticket_model, "create", [{ name: i.subject, description: i.description, partner_id: i.partner_id }]);
        return { ticket_id: ticketId, open: "/pulsesupport/dashboard" };
      },
    },
    planifier_rappel: {
      description: "Créer un rendez-vous téléphonique réel de 30 minutes dans Odoo après autorisation explicite du client et du créneau. Rappels activés requis; tenir compte des horaires callback_hours lus sur l'agent.",
      input: z.object({ ...input, datetime_utc: z.string().datetime({ offset: true }).describe("Début confirmé du rappel en ISO 8601 avec fuseau."), reason: text.describe("Motif du rappel client."), confirmed: z.boolean().describe("Autorisation explicite du client pour ce créneau.") }),
      run: async (ctx, i) => {
        if (!i.confirmed) throw new Error("Le client et le créneau doivent être explicitement confirmés.");
        const { agent, odoo } = await support(ctx, i.agent_id);
        if (!agent.callback_enabled) throw new Error("Les rappels ne sont pas activés pour cet agent.");
        await customer(odoo, i.partner_id);
        const start = new Date(i.datetime_utc);
        if (start.getTime() <= Date.now()) throw new Error("Le rappel doit être dans le futur.");
        const fmt = (d: Date) => d.toISOString().slice(0, 19).replace("T", " ");
        const name = `Rappel client – ${i.reason}`.slice(0, 120);
        const existing = await odoo.call<{ id: number }[]>("calendar.event", "search_read", [[["start", "=", fmt(start)], ["name", "=", name], ["partner_ids", "in", [i.partner_id]]]], { fields: ["id"], limit: 1 });
        if (existing[0]) return { event_id: existing[0].id, deja_present: true, open: "/pulsesupport/dashboard" };
        const eventId = await odoo.call<number>("calendar.event", "create", [{ name, start: fmt(start), stop: fmt(new Date(start.getTime() + 30 * 60_000)), partner_ids: [[6, 0, [i.partner_id]]], description: i.reason }]);
        return { event_id: eventId, start_utc: start.toISOString(), open: "/pulsesupport/dashboard" };
      },
    },
  },
};

// Preserve the underlying RLS client; authorize owner_id resources explicitly even in cron runs.
export const supportActions = hardenToolGroup(Object.fromEntries(Object.entries(directSupportActions).map(([app, actions]) => [app,
  Object.fromEntries(Object.entries(actions).map(([name, def]) => [name, { ...def, run: (ctx: Ctx, i: unknown) => {
    const db = (Reflect.get(ctx.db, ACTION_BASE_CLIENT) ?? ctx.db) as Ctx["db"];
    return def.run({ ...ctx, db }, i);
  } }]))
])));
