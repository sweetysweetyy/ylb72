import { Button } from "@/skyqrcode/components/Button";
import { Link } from "@tanstack/react-router";
import { Activity, ArrowLeft, Clock, Download, QrCode, Smartphone, TrendingUp, Trophy } from "lucide-react";
import { useMemo, useState } from "react";
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import { Backdrop } from "@/skyqrcode/components/Backdrop";
import { QrGraphic } from "@/skyqrcode/components/QrGraphic";
import { useQrCodes, useScans, type QrItem, type QrScan } from "@/skyqrcode/lib/use-qr-codes";
import { formatQrDate, qrContent } from "@/skyqrcode/lib/qr";
import { cn } from "@/lib/utils";


const RANGES = [7, 30, 90] as const;
const DAY = 86400000;

function dayKey(d: Date) {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function share(scans: QrScan[], field: "device" | "os" | "browser") {
  const m = new Map<string, number>();
  scans.forEach((s) => m.set(s[field], (m.get(s[field]) ?? 0) + 1));
  return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ name, n, pct: scans.length ? Math.round((n / scans.length) * 100) : 0 }));
}

function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function exportCsv(scans: QrScan[], byId: Map<string, QrItem>) {
  const rows = [["date", "url", "appareil", "systeme", "navigateur", "pays"], ...scans.map((s) => [s.scanned_at, byId.get(s.qr_id)?.url ?? "", s.device, s.os, s.browser, s.country ?? ""])];
  const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = "qr-statistiques.csv";
  a.click();
}

function Card({ className, children }: { className?: string; children: React.ReactNode }) {
  return <section className={cn("sqr-glass-strong rounded-[1.75rem] p-5 sm:p-6", className)}>{children}</section>;
}

function Kpi({ icon: Icon, label, value, hint }: { icon: typeof Activity; label: string; value: string | number; hint?: string }) {
  return (
    <Card>
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span className="grid h-7 w-7 place-items-center rounded-lg bg-secondary text-foreground">
          <Icon className="h-3.5 w-3.5" />
        </span>
        {label}
      </div>
      <p className="mt-4 truncate text-3xl font-semibold tracking-tight">{value}</p>
      {hint && <p className="mt-1 truncate text-xs text-muted-foreground">{hint}</p>}
    </Card>
  );
}

export function Stats() {
  const [range, setRange] = useState<(typeof RANGES)[number]>(30);
  const { data: items = [] } = useQrCodes();
  const { data: allScans = [], isLoading } = useScans();
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);

  const stats = useMemo(() => {
    const now = Date.now();
    const scans = allScans.filter((s) => now - new Date(s.scanned_at).getTime() < range * DAY);
    const prev = allScans.filter((s) => {
      const age = now - new Date(s.scanned_at).getTime();
      return age >= range * DAY && age < 2 * range * DAY;
    }).length;
    const trend = prev ? Math.round(((scans.length - prev) / prev) * 100) : null;

    const buckets = new Map<string, number>();
    scans.forEach((s) => {
      const k = dayKey(new Date(s.scanned_at));
      buckets.set(k, (buckets.get(k) ?? 0) + 1);
    });
    const series = Array.from({ length: range }, (_, i) => {
      const d = new Date(now - (range - 1 - i) * DAY);
      return { label: d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" }), scans: buckets.get(dayKey(d)) ?? 0 };
    });

    const per = new Map<string, number>();
    scans.forEach((s) => per.set(s.qr_id, (per.get(s.qr_id) ?? 0) + 1));
    const top = [...per.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id, n]) => ({ item: byId.get(id), n }));

    const created = items.filter((i) => now - new Date(i.created_at).getTime() < range * DAY).length;
    const dynamicCount = items.filter((i) => i.dynamic).length;
    const today = allScans.filter((s) => dayKey(new Date(s.scanned_at)) === dayKey(new Date())).length;

    return { scans, trend, series, top, created, dynamicCount, today, devices: share(scans, "device"), os: share(scans, "os"), browsers: share(scans, "browser") };
  }, [allScans, items, range, byId]);

  return (
    <div className="relative min-h-dvh w-full bg-background">
      <Backdrop />
      <main className="relative z-10 mx-auto w-full max-w-6xl px-4 pb-16 pt-5 sm:px-6">
        <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Link to="/skyqrcode/dashboard" aria-label="Retour au générateur" className="sqr-glass grid h-10 w-10 shrink-0 place-items-center rounded-full transition hover:scale-105">
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div className="min-w-0">
              <h1 className="truncate text-2xl font-medium tracking-tight sm:text-3xl">Statistiques</h1>
              <p className="truncate text-sm text-muted-foreground">Activité de vos QR Codes dynamiques</p>
            </div>
          </div>
          <div className="sqr-glass inline-flex rounded-full p-1 text-xs" role="radiogroup" aria-label="Période">
            {RANGES.map((r) => (
              <Button
                key={r}
                type="button"
                role="radio"
                aria-checked={range === r}
                onClick={() => setRange(r)}
                className={cn("rounded-full px-3 py-1.5 transition", range === r ? "bg-card text-foreground shadow-[var(--sqr-shadow-soft)]" : "text-muted-foreground hover:text-foreground")}
              >
                {r} j
              </Button>
            ))}
          </div>
        </header>

        <div className="mt-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <Kpi
            icon={Activity}
            label="Scans"
            value={isLoading ? "…" : stats.scans.length}
            hint={stats.trend === null ? `sur ${range} jours` : `${stats.trend >= 0 ? "+" : ""}${stats.trend}% vs période précédente`}
          />
          <Kpi icon={TrendingUp} label="Aujourd'hui" value={stats.today} hint="scans depuis minuit" />
          <Kpi icon={QrCode} label="QR Codes" value={items.length} hint={`${stats.dynamicCount} dynamique${stats.dynamicCount > 1 ? "s" : ""} · ${stats.created} créé${stats.created > 1 ? "s" : ""} sur ${range} j`} />
          <Kpi icon={Smartphone} label="Mobile" value={`${stats.devices.find((d) => d.name === "Mobile")?.pct ?? 0}%`} hint="des scans" />
        </div>

        <div className="mt-3 grid gap-3 sm:mt-4 sm:gap-4 lg:grid-cols-3">
          <Card className="sqr-holo-glow lg:col-span-2">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Évolution des scans</h2>
              <Button
                type="button"
                onClick={() => exportCsv(stats.scans, byId)}
                disabled={!stats.scans.length}
                className="flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1.5 text-xs transition hover:bg-accent disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" /> Exporter CSV
              </Button>
            </div>
            <div className="mt-4 h-56">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={stats.series} margin={{ top: 5, right: 5, left: 5, bottom: 0 }}>
                  <defs>
                    <linearGradient id="holoStroke" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor="var(--sqr-holo-cyan)" />
                      <stop offset="50%" stopColor="var(--sqr-holo-violet)" />
                      <stop offset="100%" stopColor="var(--sqr-holo-pink)" />
                    </linearGradient>
                    <linearGradient id="holoFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--sqr-holo-violet)" stopOpacity={0.3} />
                      <stop offset="100%" stopColor="var(--sqr-holo-cyan)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} interval="preserveStartEnd" minTickGap={30} />
                  <Tooltip contentStyle={{ borderRadius: 12, border: "none", boxShadow: "var(--sqr-shadow-soft)" }} formatter={(v: number) => [v, "Scans"]} />
                  <Area type="monotone" dataKey="scans" stroke="url(#holoStroke)" strokeWidth={2.5} fill="url(#holoFill)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card>
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <Trophy className="h-4 w-4" /> Top QR Codes
            </h2>
            <ul className="mt-4 space-y-3">
              {stats.top.length === 0 && <li className="py-6 text-center text-sm text-muted-foreground">Aucun scan sur cette période.</li>}
              {stats.top.map(({ item, n }) => (
                <li key={item?.id ?? n} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3">
                  <div className="h-9 w-9 shrink-0 rounded-lg bg-card p-1">{item && <QrGraphic url={qrContent(item)} className="h-full w-full" label="" />}</div>
                  <div className="min-w-0">
                    <p className="truncate text-sm">{item ? hostOf(item.url) : "Supprimé"}</p>
                    <div className="mt-1 h-1.5 rounded-full bg-secondary">
                      <div className="h-full rounded-full bg-[image:var(--sqr-gradient-holo)]" style={{ width: `${Math.round((n / (stats.top[0]?.n || 1)) * 100)}%` }} />
                    </div>
                  </div>
                  <span className="shrink-0 text-sm font-medium">{n}</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <div className="mt-3 grid gap-3 sm:mt-4 sm:gap-4 md:grid-cols-3">
          {[
            { title: "Appareils", data: stats.devices },
            { title: "Systèmes", data: stats.os },
            { title: "Navigateurs", data: stats.browsers },
          ].map(({ title, data }) => (
            <Card key={title}>
              <h2 className="text-sm font-semibold">{title}</h2>
              <ul className="mt-4 space-y-3">
                {data.length === 0 && <li className="py-4 text-center text-sm text-muted-foreground">—</li>}
                {data.slice(0, 5).map((d) => (
                  <li key={d.name}>
                    <div className="flex justify-between text-xs">
                      <span>{d.name}</span>
                      <span className="text-muted-foreground">{d.pct}%</span>
                    </div>
                    <div className="mt-1 h-1.5 rounded-full bg-secondary">
                      <div className="h-full rounded-full bg-[linear-gradient(90deg,var(--sqr-holo-cyan),var(--sqr-holo-violet))]" style={{ width: `${d.pct}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>

        <Card className="mt-3 sm:mt-4">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <Clock className="h-4 w-4" /> Activité récente
          </h2>
          <ul className="mt-3 divide-y divide-border">
            {allScans.length === 0 && (
              <li className="py-6 text-center text-sm text-muted-foreground">Créez un QR Code dynamique et scannez-le : l'activité apparaîtra ici.</li>
            )}
            {allScans.slice(0, 12).map((s) => (
              <li key={s.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2.5 text-sm">
                <span className="min-w-0 truncate">{byId.get(s.qr_id)?.url ?? "QR Code supprimé"}</span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {s.device} · {s.os}{s.country ? ` · ${s.country}` : ""} · {formatQrDate(s.scanned_at)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </main>
    </div>
  );
}
