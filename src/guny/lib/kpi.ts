export const STAT_EVENTS = ["accepted", "delivered", "opened", "clicked", "failed", "unsubscribed", "complained"] as const;

export type Kpis = {
  accepted: number; delivered: number; opened: number; uniqueOpened: number; clicked: number; uniqueClicked: number;
  bounced: number; unsubscribed: number; complained: number; deliveryRate: number; openRate: number; clickRate: number;
};

export type MgEvent = { id: string; event: string; recipient: string; time: string; detail: string };

type Obj = Record<string, unknown>;
const num = (o: unknown, ...path: string[]): number => {
  let v: unknown = o;
  for (const k of path) v = v && typeof v === "object" ? (v as Obj)[k] : undefined;
  return typeof v === "number" ? v : 0;
};

export const rate = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 10000) / 100 : 0);

/** Sums Mailgun stats rows (tags/{tag}/stats or stats/total) into KPIs. Unique counts fall back to event-based values. */
export function kpisFromStats(stats: unknown[], fallbackUnique: { opened: number; clicked: number } = { opened: 0, clicked: 0 }): Kpis {
  const t = { accepted: 0, delivered: 0, opened: 0, uniqueOpened: 0, clicked: 0, uniqueClicked: 0, bounced: 0, unsubscribed: 0, complained: 0 };
  for (const s of stats) {
    t.accepted += num(s, "accepted", "total");
    t.delivered += num(s, "delivered", "total");
    t.opened += num(s, "opened", "total");
    t.uniqueOpened += num(s, "opened", "unique");
    t.clicked += num(s, "clicked", "total");
    t.uniqueClicked += num(s, "clicked", "unique");
    t.bounced += num(s, "failed", "permanent", "total");
    t.unsubscribed += num(s, "unsubscribed", "total");
    t.complained += num(s, "complained", "total");
  }
  if (!t.uniqueOpened) t.uniqueOpened = Math.min(fallbackUnique.opened || t.opened, t.opened || fallbackUnique.opened);
  if (!t.uniqueClicked) t.uniqueClicked = Math.min(fallbackUnique.clicked || t.clicked, t.clicked || fallbackUnique.clicked);
  return { ...t, deliveryRate: rate(t.delivered, t.accepted), openRate: rate(t.uniqueOpened, t.delivered), clickRate: rate(t.uniqueClicked, t.delivered) };
}

export function uniqueRecipients(events: MgEvent[], type: string) {
  return new Set(events.filter((e) => e.event === type).map((e) => e.recipient)).size;
}

/** Maps a raw Mailgun event item to a compact row. */
export function toEvent(raw: unknown): MgEvent {
  const r = (raw ?? {}) as Obj;
  const ts = typeof r["timestamp"] === "number" ? (r["timestamp"] as number) * 1000 : Date.now();
  const ds = (r["delivery-status"] ?? {}) as Obj;
  const ci = (r["client-info"] ?? {}) as Obj;
  const detail = [r["url"], r["reason"], ds["description"] || ds["message"], ci["device-type"], ci["client-name"]].filter((x) => typeof x === "string" && x).join(" · ");
  const ev = String(r["event"] ?? "");
  return { id: String(r["id"] ?? `${ev}-${ts}`), event: ev === "failed" && r["severity"] === "permanent" ? "bounced" : ev, recipient: String(r["recipient"] ?? ""), time: new Date(ts).toISOString(), detail };
}
