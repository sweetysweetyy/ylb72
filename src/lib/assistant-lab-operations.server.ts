import { z } from "zod";
import type { Action, Ctx } from "./assistant-apps.server";
import { validateEntry, trialBalance } from "@/skycomptable/lib/accounting";

const id = z.string().uuid();
const text = z.string().trim().min(1).max(4000);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v => !Number.isNaN(Date.parse(v)), "Date invalide");
const timestamp = z.string().datetime({ offset: true });
const limit = z.number().int().min(1).max(100).default(30);
const result = (data: unknown, open: string) => ({ data, open });
function checked<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}

/** Company rows use membership, not user_id. Check before every company query, including cron. */
export async function requireCompany(ctx: Ctx, companyId: string, write = false) {
  const membership = checked(await ctx.db.from("skc_company_memberships").select("role")
    .eq("user_id", ctx.userId).eq("company_id", companyId).eq("status", "active").maybeSingle());
  if (!membership || (write && !["owner", "accountant"].includes(membership.role))) throw new Error("Accès à cette société non autorisé.");
  return membership;
}
export async function requireQueue(ctx: Ctx, queueId: string) {
  const queue = checked(await ctx.db.from("qf_queues").select("id,is_active,name")
    .eq("id", queueId).eq("owner_id", ctx.userId).maybeSingle());
  if (!queue) throw new Error("File d'attente introuvable dans votre compte.");
  return queue;
}

const companyRead = (table: string, columns: string, open: string): Action => ({
  description: `Lire ${table} de la société autorisée. company_id obtenu par lire_societes.`,
  input: z.object({ company_id: id, limite: limit }),
  run: async (ctx, i) => {
    await requireCompany(ctx, i.company_id);
    return result(checked(await ctx.db.from(table).select(columns).eq("company_id", i.company_id).limit(i.limite)), open);
  },
});

export const labOperations: Record<string, Record<string, Action>> = {
  skycomptable: {
    lire_societes: {
      description: "Lire les sociétés comptables dont vous êtes membre actif et votre rôle. Utiliser leur company_id pour les autres opérations.",
      input: z.object({}),
      run: async ctx => {
        const memberships = checked(await ctx.db.from("skc_company_memberships").select("company_id,role").eq("user_id", ctx.userId).eq("status", "active"));
        if (!memberships?.length) return result([], "/skycomptable/societe");
        const companies = checked(await ctx.db.from("skc_companies").select("id,name,currency_code").in("id", memberships.map(m => m.company_id)));
        return result((companies ?? []).map(c => ({ ...c, role: memberships.find(m => m.company_id === c.id)?.role })), "/skycomptable/societe");
      },
    },
    lire_journaux: companyRead("skc_journals", "id,code,name,journal_type,is_active", "/skycomptable/journaux"),
    lire_comptes: companyRead("skc_chart_accounts", "id,code,name,account_type,is_active", "/skycomptable/comptes"),
    lire_ecritures: {
      description: "Lire les écritures et leurs lignes (grand livre) de la société autorisée, avec dates et statut facultatifs.",
      input: z.object({ company_id: id, depuis: date.optional(), jusqua: date.optional(), statut: z.enum(["draft", "posted"]).optional(), limite: limit }),
      run: async (ctx, i) => {
        await requireCompany(ctx, i.company_id);
        let q = ctx.db.from("skc_accounting_entries").select("id,entry_date,entry_number,description,status,skc_accounting_entry_lines(account_id,label,debit,credit)").eq("company_id", i.company_id).order("entry_date", { ascending: false }).limit(i.limite);
        if (i.depuis) q = q.gte("entry_date", i.depuis);
        if (i.jusqua) q = q.lte("entry_date", i.jusqua);
        if (i.statut) q = q.eq("status", i.statut);
        return result(checked(await q), "/skycomptable/grand-livre");
      },
    },
    lire_balance: {
      description: "Calculer une balance réelle sur les écritures comptabilisées d'une société autorisée, sans inclure les brouillons.",
      input: z.object({ company_id: id, depuis: date.optional(), jusqua: date.optional() }),
      run: async (ctx, i) => {
        await requireCompany(ctx, i.company_id);
        let q = ctx.db.from("skc_accounting_entry_lines").select("account_id,debit,credit,skc_accounting_entries!inner(status,entry_date)").eq("company_id", i.company_id).eq("skc_accounting_entries.status", "posted");
        if (i.depuis) q = q.gte("skc_accounting_entries.entry_date", i.depuis);
        if (i.jusqua) q = q.lte("skc_accounting_entries.entry_date", i.jusqua);
        // Page every line: never silently return a balance truncated by PostgREST's row cap.
        const lines: { account_id: string; debit: number; credit: number }[] = [];
        for (let offset = 0; ; offset += 500) {
          const page = checked(await q.order("id").range(offset, offset + 499)) ?? [];
          lines.push(...page);
          if (page.length < 500) break;
        }
        return result(trialBalance(lines), "/skycomptable/balance");
      },
    },
    creer_ecriture: {
      description: "Créer une écriture comptable équilibrée en BROUILLON avec ses lignes, réservée aux propriétaires/comptables. Ne comptabilise pas et ne numérote pas définitivement.",
      input: z.object({ company_id: id, journal_id: id, entry_date: date, description: text, reference: text.optional(), lignes: z.array(z.object({ account_id: id, label: text, debit: z.number().finite().nonnegative(), credit: z.number().finite().nonnegative() })).min(2).max(100) }),
      run: async (ctx, i) => {
        await requireCompany(ctx, i.company_id, true);
        const errors = validateEntry(i.lignes);
        if (errors.length) throw new Error(errors.join(" "));
        const journal = checked(await ctx.db.from("skc_journals").select("id").eq("company_id", i.company_id).eq("id", i.journal_id).eq("is_active", true).maybeSingle());
        if (!journal) throw new Error("Journal actif de cette société requis.");
        const ids = [...new Set(i.lignes.map((l: { account_id: string }) => l.account_id))];
        const accounts = checked(await ctx.db.from("skc_chart_accounts").select("id").eq("company_id", i.company_id).eq("is_active", true).in("id", ids));
        if (accounts?.length !== ids.length) throw new Error("Tous les comptes doivent être actifs et appartenir à cette société.");
        const entryId = crypto.randomUUID();
        checked(await ctx.db.from("skc_accounting_entries").insert({ id: entryId, company_id: i.company_id, journal_id: i.journal_id, entry_date: i.entry_date, description: i.description, reference: i.reference ?? null, status: "draft", created_by: ctx.userId }));
        const saved = await ctx.db.from("skc_accounting_entry_lines").insert(i.lignes.map((l: Record<string, unknown>, index: number) => ({ ...l, company_id: i.company_id, entry_id: entryId, line_number: index + 1 })));
        if (saved.error) {
          checked(await ctx.db.from("skc_accounting_entries").delete().eq("id", entryId).eq("company_id", i.company_id));
          throw new Error(saved.error.message);
        }
        return { id: entryId, status: "draft", open: "/skycomptable/ecritures" };
      },
    },
  },
  queueflow: {
    lire_files: {
      description: "Lire vos files d'attente Queue Flow, leur identifiant, nom et état.", input: z.object({}),
      run: async ctx => result(checked(await ctx.db.from("qf_queues").select("id,name,slug,is_active,business_name").eq("owner_id", ctx.userId)), "/queueflow/dashboard"),
    },
    creer_file: {
      description: "Créer une vraie file d'attente Queue Flow à votre nom.", input: z.object({ name: text, business_name: text.optional() }),
      run: async (ctx, i) => result(checked(await ctx.db.from("qf_queues").insert({ owner_id: ctx.userId, name: i.name, business_name: i.business_name ?? "", slug: crypto.randomUUID().replace(/-/g, ""), is_active: true }).select("id,name,slug").single()), "/queueflow/dashboard"),
    },
    lire_file: {
      description: "Lire les tickets d'une de vos files d'attente dans l'ordre de passage.", input: z.object({ queue_id: id, statut: z.enum(["waiting", "serving", "done", "skipped"]).optional(), limite: limit }),
      run: async (ctx, i) => {
        await requireQueue(ctx, i.queue_id);
        let q = ctx.db.from("qf_queue_entries").select("id,full_name,phone,email,reason,status,ticket_number,sort_order,created_at").eq("queue_id", i.queue_id).order("sort_order").limit(i.limite);
        if (i.statut) q = q.eq("status", i.statut);
        return result(checked(await q), "/queueflow/dashboard");
      },
    },
    ajouter_client: {
      description: "Ajouter réellement un client à une de vos files ouvertes. Le numéro de ticket est attribué par les règles natives.",
      input: z.object({ queue_id: id, full_name: text, phone: z.string().min(6).max(30), email: z.string().email().optional(), reason: text.optional() }),
      run: async (ctx, i) => {
        const queue = await requireQueue(ctx, i.queue_id);
        if (!queue.is_active) throw new Error("La file est fermée.");
        return result(checked(await ctx.db.from("qf_queue_entries").insert(i).select("id,ticket_number,status").single()), "/queueflow/dashboard");
      },
    },
    appeler_suivant: {
      description: "Appeler le prochain client en attente dans votre file, uniquement si aucun client n'est déjà en cours.", input: z.object({ queue_id: id }),
      run: async (ctx, i) => {
        const queue = await requireQueue(ctx, i.queue_id);
        if (!queue.is_active) throw new Error("La file est fermée.");
        const serving = checked(await ctx.db.from("qf_queue_entries").select("id").eq("queue_id", i.queue_id).eq("status", "serving").limit(1).maybeSingle());
        if (serving) throw new Error("Terminez d'abord le client en cours.");
        const next = checked(await ctx.db.from("qf_queue_entries").select("id").eq("queue_id", i.queue_id).eq("status", "waiting").order("sort_order").order("id").limit(1).maybeSingle());
        if (!next) return { empty: true, open: "/queueflow/dashboard" };
        const changed = checked(await ctx.db.from("qf_queue_entries").update({ status: "serving" }).eq("queue_id", i.queue_id).eq("id", next.id).eq("status", "waiting").select("id,full_name,ticket_number").maybeSingle());
        if (!changed) throw new Error("Le ticket a changé : relisez la file.");
        return result(changed, "/queueflow/dashboard");
      },
    },
    terminer_ticket: {
      description: "Terminer un ticket en cours dans votre file (done), ou ignorer un ticket en attente (skipped).", input: z.object({ queue_id: id, ticket_id: id, statut: z.enum(["done", "skipped"]) }),
      run: async (ctx, i) => {
        await requireQueue(ctx, i.queue_id);
        const saved = checked(await ctx.db.from("qf_queue_entries").update({ status: i.statut, served_at: new Date().toISOString() }).eq("queue_id", i.queue_id).eq("id", i.ticket_id).eq("status", i.statut === "done" ? "serving" : "waiting").select("id,status").maybeSingle());
        if (!saved) throw new Error("Ticket introuvable ou état incompatible.");
        return result(saved, "/queueflow/dashboard");
      },
    },
    modifier_file: {
      description: "Ouvrir ou fermer une de vos files Queue Flow.", input: z.object({ queue_id: id, is_active: z.boolean() }),
      run: async (ctx, i) => {
        await requireQueue(ctx, i.queue_id);
        return result(checked(await ctx.db.from("qf_queues").update({ is_active: i.is_active }).eq("id", i.queue_id).eq("owner_id", ctx.userId).select("id,is_active").single()), "/queueflow/dashboard");
      },
    },
  },
  pulse: {
    lire_indicateurs: {
      description: "Lire le dernier instantané réel Odoo de Pulse, sa date et ses KPI. Exclut la démonstration.", input: z.object({}),
      run: async ctx => {
        const snap = checked(await ctx.db.from("pls_kpi_snapshots").select("id,source,data,created_at").eq("user_id", ctx.userId).eq("source", "odoo").order("created_at", { ascending: false }).limit(1).maybeSingle());
        if (!snap) throw new Error("Aucun instantané réel Pulse : synchronisez Odoo.");
        return result(snap, "/pulse");
      },
    },
    synchroniser_odoo: {
      description: "Actualiser réellement les indicateurs Pulse depuis la connexion Odoo partagée et enregistrer l'instantané.", input: z.object({}),
      run: async ctx => {
        const { syncPulseCore } = await import("@/pulse/lib/sync.server");
        return result(await syncPulseCore(ctx.db, ctx.userId), "/pulse");
      },
    },
  },
  planning: {
    lire_planning: {
      description: "Lire les éléments du Planning officiel /planning, tâches et événements, sans synchronisation Google.", input: z.object({ limite: limit }),
      run: async (ctx, i) => result(checked(await ctx.db.from("pa_planning_items").select("id,kind,title,start_at,end_at,due_at,status,priority,description").eq("user_id", ctx.userId).order("created_at", { ascending: false }).limit(i.limite)), "/planning"),
    },
    creer_element: {
      description: "Créer réellement une tâche ou un rendez-vous dans Planning. Les dates doivent inclure le fuseau. Pas de synchronisation Google.",
      input: z.object({ kind: z.enum(["event", "task"]), title: text, description: text.optional(), start_at: timestamp.optional(), end_at: timestamp.optional(), due_at: timestamp.optional(), priority: z.enum(["low", "normal", "high", "urgent"]).default("normal") }),
      run: async (ctx, i) => {
        if (i.kind === "event" && (!i.start_at || !i.end_at || Date.parse(i.end_at) <= Date.parse(i.start_at))) throw new Error("Un rendez-vous exige un début et une fin postérieure.");
        return result(checked(await ctx.db.from("pa_planning_items").insert({ ...i, user_id: ctx.userId, status: "planned", board_column: "todo" }).select("id,title,kind").single()), "/planning");
      },
    },
    terminer_tache: {
      description: "Terminer une tâche existante du Planning de votre compte, sans modifier un rendez-vous.", input: z.object({ item_id: id }),
      run: async (ctx, i) => {
        const saved = checked(await ctx.db.from("pa_planning_items").update({ status: "done", board_column: "done", updated_at: new Date().toISOString() }).eq("user_id", ctx.userId).eq("id", i.item_id).eq("kind", "task").select("id,status").maybeSingle());
        if (!saved) throw new Error("Tâche introuvable dans votre Planning.");
        return result(saved, "/planning");
      },
    },
  },
};
