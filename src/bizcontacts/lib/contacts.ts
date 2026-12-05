import type { Database } from "@/bizcontacts/types";

export type Contact = Database["public"]["Tables"]["biz_contacts"]["Row"];
export type Profile = Database["public"]["Tables"]["biz_profiles"]["Row"];
export type Interaction = Database["public"]["Tables"]["biz_interactions"]["Row"];

export const STATUSES = [
  { id: "prospect", label: "Prospect", plural: "Prospects", tone: "neutral" },
  { id: "lead", label: "Lead chaud", plural: "Leads chauds", tone: "signal" },
  { id: "partenaire", label: "Partenaire", plural: "Partenaires", tone: "sky" },
  { id: "client", label: "Client", plural: "Clients", tone: "gold" },
  { id: "vip", label: "VIP", plural: "VIP", tone: "gold" },
  { id: "fournisseur", label: "Fournisseur", plural: "Fournisseurs", tone: "neutral" },
] as const;
export type StatusId = (typeof STATUSES)[number]["id"];

export function statusMeta(id: string) {
  return STATUSES.find((s) => s.id === id) ?? STATUSES[0];
}

export function fullName(c: { first_name: string; last_name: string }) {
  return `${c.first_name} ${c.last_name}`.trim() || "Sans nom";
}

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "·";
}

export function roleLine(title: string, company: string, sep = ", ") {
  return [title, company].filter(Boolean).join(sep);
}

/** ISO-8601 week number. */
export function isoWeek(d: Date) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

export function startOfWeek(d: Date) {
  const s = new Date(d);
  s.setHours(0, 0, 0, 0);
  s.setDate(s.getDate() - ((s.getDay() + 6) % 7));
  return s;
}

/** Whole calendar days from today to the date (negative when overdue). */
export function daysUntil(iso: string, now = new Date()) {
  const a = new Date(now);
  a.setHours(0, 0, 0, 0);
  const b = new Date(iso);
  b.setHours(0, 0, 0, 0);
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

/** A follow-up is urgent when overdue or due within the next 2 days. */
export function isUrgent(c: Pick<Contact, "next_followup_at">, now = new Date()) {
  return !!c.next_followup_at && daysUntil(c.next_followup_at, now) <= 2;
}

export function followupLabel(iso: string | null, now = new Date()) {
  if (!iso) return "—";
  const d = daysUntil(iso, now);
  if (d === 0) return "J";
  return d > 0 ? `J+${d}` : `J${d}`;
}

/** Number of lit bars (0–5) for a 0–100 score. */
export function scoreBars(score: number) {
  return Math.max(0, Math.min(5, Math.ceil(score / 20)));
}

/** Activity bars: contacts created in each of the last 5 weeks (oldest first), scaled to 0–1. */
export function weeklyActivity(dates: string[], now = new Date()) {
  const start = startOfWeek(now).getTime();
  const week = 7 * 86400000;
  const counts = [0, 0, 0, 0, 0];
  for (const d of dates) {
    const t = new Date(d).getTime();
    const back = t >= start ? 0 : Math.ceil((start - t) / week);
    if (back <= 4) counts[4 - back]! += 1;
  }
  const max = Math.max(1, ...counts);
  return counts.map((c) => c / max);
}
