import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { mailgunConfig, mailgunGet, withUserMailgun } from "./mailgun.server";
import { STAT_EVENTS, kpisFromStats, toEvent, uniqueRecipients, type Kpis, type MgEvent } from "./kpi";
import { gy } from "@/guny/lib/db";

const statParams = (duration: string): [string, string][] => [...STAT_EVENTS.map((e): [string, string] => ["event", e]), ["duration", duration]];
const statsOf = (r: unknown): unknown[] => (r && typeof r === "object" && Array.isArray((r as { stats?: unknown }).stats) ? (r as { stats: unknown[] }).stats : []);

/** A — KPIs and B — recipient events for one campaign, fetched from Mailgun and cached in campaign_kpis. */
export const getCampaignKpis = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ campaignId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<{ kpis: Kpis | null; events: MgEvent[]; syncedAt: string | null; error: string | null }> => withUserMailgun(context.userId, async () => {
    const sb = context.supabase;
    const { data: c } = await gy(sb).from("guny_campaigns").select("id,user_id").eq("id", data.campaignId).maybeSingle();
    if (!c) return { kpis: null, events: [], syncedAt: null, error: "Campagne introuvable." };
    if (!mailgunConfig()) return { kpis: null, events: [], syncedAt: null, error: "Mailgun n'est pas configuré." };
    try {
      const [stats, ev] = await Promise.all([
        mailgunGet(`/tags/${encodeURIComponent(c.id)}/stats`, statParams("90d")),
        mailgunGet("/events", [["tags", c.id], ["limit", "300"], ["ascending", "no"]]),
      ]);
      const items = ev && typeof ev === "object" && Array.isArray((ev as { items?: unknown }).items) ? (ev as { items: unknown[] }).items : [];
      const events = items.map(toEvent);
      const kpis = kpisFromStats(statsOf(stats), { opened: uniqueRecipients(events, "opened"), clicked: uniqueRecipients(events, "clicked") });
      const syncedAt = new Date().toISOString();
      await kpiTable(sb).upsert({
        campaign_id: c.id, user_id: c.user_id, delivered_count: kpis.delivered, opened_count: kpis.opened, unique_opened_count: kpis.uniqueOpened,
        clicked_count: kpis.clicked, unique_clicked_count: kpis.uniqueClicked, bounced_count: kpis.bounced, unsubscribed_count: kpis.unsubscribed,
        complained_count: kpis.complained, delivery_rate: kpis.deliveryRate, open_rate: kpis.openRate, click_rate: kpis.clickRate,
        last_synced_at: syncedAt, updated_at: syncedAt, raw_stats: { accepted: kpis.accepted },
      });
      return { kpis, events, syncedAt, error: null };
    } catch (e) {
      return { kpis: null, events: [], syncedAt: null, error: e instanceof Error ? e.message : "Lecture Mailgun impossible." };
    }
  }));

/** C — account-wide totals from Mailgun plus cached per-campaign KPIs. */
export const getGlobalStats = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ duration: z.enum(["7d", "30d", "90d"]) }).parse(d))
  .handler(async ({ data, context }) => withUserMailgun(context.userId, async () => {
    const sb = context.supabase;
    const [{ data: rows }, { data: camps }] = await Promise.all([
      kpiTable(sb).select("*"),
      gy(sb).from("guny_campaigns").select("id,name,sent_count,sent_at,status").neq("status", "draft").order("sent_at", { ascending: false, nullsFirst: false }),
    ]);
    const byId = new Map(((rows ?? []) as KpiRow[]).map((r) => [r.campaign_id, r]));
    const campaigns = (camps ?? []).map((c) => ({ ...c, kpi: byId.get(c.id) ?? null }));
    if (!mailgunConfig()) return { totals: null, campaigns, error: "Mailgun n'est pas configuré." };
    try {
      const r = await mailgunGet("/stats/total", statParams(data.duration));
      return { totals: kpisFromStats(statsOf(r)), campaigns, error: null };
    } catch (e) {
      return { totals: null, campaigns, error: e instanceof Error ? e.message : "Lecture Mailgun impossible." };
    }
  }));

// guny_campaign_kpis is created by the manual Guny SQL; untyped until generated types include it.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function kpiTable(sb: unknown) { return (sb as any).from("guny_campaign_kpis"); }
type KpiRow = { campaign_id: string; user_id: string; delivered_count: number; opened_count: number; unique_opened_count: number; clicked_count: number; unique_clicked_count: number; bounced_count: number; complained_count: number; unsubscribed_count: number; delivery_rate: number; open_rate: number; click_rate: number; last_synced_at: string; updated_at: string };
