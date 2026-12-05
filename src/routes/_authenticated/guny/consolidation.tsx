import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/guny/components/ui/button";
import { AppHeader } from "@/guny/components/AppHeader";
import { KpiCards } from "@/guny/components/KpiCards";
import { getGlobalStats } from "@/guny/lib/kpi.functions";

export const Route = createFileRoute("/_authenticated/guny/consolidation")({
  head: () => ({ meta: [{ title: "Consolidation — Mailcraft" }, { name: "description", content: "Vue globale de vos campagnes email." }, { property: "og:title", content: "Consolidation — Mailcraft" }, { property: "og:description", content: "Vue globale de vos campagnes email." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: Consolidation,
});

const PERIODS = [{ v: "7d", l: "7 jours" }, { v: "30d", l: "30 jours" }, { v: "90d", l: "90 jours" }] as const;

function Consolidation() {
  const fetchStats = useServerFn(getGlobalStats);
  const [duration, setDuration] = useState<"7d" | "30d" | "90d">("30d");
  const q = useQuery({ queryKey: ["global-stats", duration], queryFn: () => fetchStats({ data: { duration } }) });

  return (
    <div className="min-h-screen">
      <AppHeader />
      <main className="mx-auto max-w-6xl space-y-8 px-5 py-8">
        <Link to="/guny/dashboard" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Tableau de bord</Link>
        <section className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div><p className="text-sm text-muted-foreground">Studio de consolidation</p><h1 className="font-display text-4xl">Vue globale</h1></div>
          <div className="flex gap-1">{PERIODS.map((p) => <Button key={p.v} size="sm" variant={duration === p.v ? "default" : "ghost"} onClick={() => setDuration(p.v)}>{p.l}</Button>)}</div>
        </section>
        {q.isLoading ? <p className="text-muted-foreground">Chargement…</p> : <>
          {q.data?.error && <p className="rounded-2xl border bg-card p-4 text-sm text-destructive">{q.data.error}</p>}
          {q.data?.totals && <KpiCards k={q.data.totals} />}
          <section>
            <h2 className="mb-3 text-lg font-semibold">Par campagne</h2>
            <p className="mb-3 text-xs text-muted-foreground">Chiffres enregistrés lors de la dernière ouverture du Studio KPI de chaque campagne.</p>
            {(q.data?.campaigns ?? []).length === 0 ? <p className="rounded-2xl border bg-card p-6 text-sm text-muted-foreground">Aucune campagne envoyée.</p> : (
              <div className="overflow-x-auto rounded-2xl border bg-card">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-muted-foreground"><tr><th className="p-3">Campagne</th><th className="p-3">Envoyés</th><th className="p-3">Délivrabilité</th><th className="p-3">Ouverture</th><th className="p-3">Clic</th><th className="p-3">Rebonds</th></tr></thead>
                  <tbody className="divide-y">
                    {q.data?.campaigns.map((c) => (
                      <tr key={c.id}>
                        <td className="p-3"><Link to="/guny/kpi/$id" params={{ id: c.id }} className="font-medium hover:underline">{c.name}</Link></td>
                        <td className="p-3">{c.sent_count}</td>
                        <td className="p-3">{c.kpi ? `${c.kpi.delivery_rate} %` : "—"}</td>
                        <td className="p-3">{c.kpi ? `${c.kpi.open_rate} %` : "—"}</td>
                        <td className="p-3">{c.kpi ? `${c.kpi.click_rate} %` : "—"}</td>
                        <td className="p-3">{c.kpi ? c.kpi.bounced_count : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>}
      </main>
    </div>
  );
}
