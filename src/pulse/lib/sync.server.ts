import type { SupabaseClient } from "@supabase/supabase-js";
import { computeSnapshot, type RawData } from "./kpi";
type Conn = { url: string; db: string; login: string; api_key: string };
async function rpc(url: string, service: string, method: string, args: unknown[]) {
  const res = await fetch(`${url}/jsonrpc`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", method: "call", params: { service, method, args }, id: Date.now() }),
  });
  if (!res.ok) throw new Error(`Odoo a répondu ${res.status}`);
  const json = (await res.json()) as { result?: unknown; error?: { data?: { message?: string }; message?: string } };
  if (json.error) throw new Error(json.error.data?.message ?? json.error.message ?? "Erreur Odoo");
  return json.result;
}

export function normalize(c: Conn): Conn {
  let url = c.url.trim().replace(/\/+$/, "");
  if (!/^https?:\/\//.test(url)) url = `https://${url}`;
  return { url, db: c.db.trim(), login: c.login.trim(), api_key: c.api_key.trim() };
}

export async function authenticate(c: Conn) {
  const uid = await rpc(c.url, "common", "authenticate", [c.db, c.login, c.api_key, {}]);
  if (!uid) throw new Error("Identifiants Odoo refusés (base, login ou clé API).");
  return uid as number;
}

type Row = Record<string, unknown>;
const m2o = (v: unknown) => (Array.isArray(v) ? String(v[1]) : "—");

async function fetchRaw(c: Conn): Promise<RawData> {
  const uid = await authenticate(c);
  const sr = (model: string, domain: unknown[], fields: string[], ctx: Row = {}) =>
    rpc(c.url, "object", "execute_kw", [c.db, uid, c.api_key, model, "search_read", [domain], { fields, limit: 5000, context: ctx }]) as Promise<Row[]>;
  const safe = async <T,>(p: Promise<T>) => {
    try {
      return await p;
    } catch {
      return null;
    }
  };
  const since = new Date(new Date().getFullYear(), new Date().getMonth() - 11, 1).toISOString().slice(0, 10);
  const modules: string[] = [];

  const [company, so, po, moves, lines, leads] = await Promise.all([
    safe(sr("res.company", [], ["name", "currency_id"])),
    safe(sr("sale.order", [["date_order", ">=", since]], ["date_order", "amount_untaxed", "state", "partner_id"])),
    safe(sr("purchase.order", [["date_order", ">=", since]], ["date_order", "amount_untaxed", "state", "partner_id"])),
    safe(
      sr(
        "account.move",
        [["move_type", "in", ["out_invoice", "in_invoice"]], ["state", "=", "posted"], "|", ["invoice_date", ">=", since], ["payment_state", "in", ["not_paid", "partial"]]],
        ["move_type", "invoice_date", "invoice_date_due", "amount_total", "amount_residual"],
      ),
    ),
    safe(sr("sale.order.line", [["order_id.state", "in", ["sale", "done"]], ["order_id.date_order", ">=", since]], ["product_id", "price_subtotal"])),
    safe(sr("crm.lead", [["type", "=", "opportunity"]], ["expected_revenue", "probability", "active"], { active_test: false })),
  ]);
  if (so) modules.push("sale");
  if (po) modules.push("purchase");
  if (moves) modules.push("account");
  if (leads) modules.push("crm");
  if (!so && !po && !moves) throw new Error("Aucun module Ventes, Achats ou Facturation accessible avec ce compte.");

  return {
    currency: company?.[0] ? m2o(company[0].currency_id) : "EUR",
    company: company?.[0] ? String(company[0].name) : undefined,
    sales: (so ?? []).map((r: any) => ({ date: String(r.date_order).slice(0, 10), amount: Number(r.amount_untaxed) || 0, confirmed: ["sale", "done"].includes(String(r.state)), partner: m2o(r.partner_id) })),
    purchases: (po ?? []).map((r: any) => ({ date: String(r.date_order).slice(0, 10), amount: Number(r.amount_untaxed) || 0, confirmed: ["purchase", "done"].includes(String(r.state)), partner: m2o(r.partner_id) })),
    invoices: (moves ?? []).map((r: any) => ({
      type: r.move_type === "out_invoice" ? ("out" as const) : ("in" as const),
      date: String(r.invoice_date || ""),
      due: r.invoice_date_due ? String(r.invoice_date_due) : null,
      total: Number(r.amount_total) || 0,
      residual: Number(r.amount_residual) || 0,
    })),
    lines: (lines ?? []).map((r: any) => ({ product: m2o(r.product_id), amount: Number(r.price_subtotal) || 0 })),
    leads: leads ? leads.map((r: any) => ({ revenue: Number(r.expected_revenue) || 0, prob: Number(r.probability) || 0, active: Boolean(r.active) })) : null,
    modules,
  };
}


export async function syncPulseCore(supabase: SupabaseClient<any, "public", any>, userId: string) {
 const { data: row, error } = await supabase.from("odoo_connections").select("url, db, username, api_key").eq("user_id", userId).maybeSingle();
 if (error) throw new Error(error.message);
 if (!row) throw new Error("Aucune connexion Odoo configurée dans le Laboratoire.");
 const snapshot = computeSnapshot(await fetchRaw(normalize({ url: row.url, db: row.db, login: row.username, api_key: row.api_key })));
 const { data, error: saveError } = await supabase.from("pls_kpi_snapshots").insert({ user_id: userId, source: "odoo", data: snapshot }).select("id,created_at").single();
 if (saveError) throw new Error(saveError.message);
 return { ...data, snapshot };
}
