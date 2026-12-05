import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { ArrowLeft, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/guny/components/ui/button";
import { AppHeader } from "@/guny/components/AppHeader";
import { KpiCards } from "@/guny/components/KpiCards";
import { supabase } from "@/integrations/supabase/client";
import { getCampaignKpis } from "@/guny/lib/kpi.functions";
import { gy } from "@/guny/lib/db";

export const Route = createFileRoute("/_authenticated/guny/kpi/$id")({
  head: () => ({ meta: [{ title: "Studio KPI — Mailcraft" }, { name: "description", content: "Performances détaillées de la campagne." }, { property: "og:title", content: "Studio KPI — Mailcraft" }, { property: "og:description", content: "Performances détaillées de la campagne." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: KpiPage,
});

const LABELS: Record<string, string> = { accepted: "Accepté", delivered: "Délivré", opened: "Ouvert", clicked: "Cliqué", bounced: "Rebond", failed: "Échec temporaire", unsubscribed: "Désinscrit", complained: "Plainte spam", stored: "Stocké" };
const FILTERS = ["all", "delivered", "opened", "clicked", "bounced", "failed", "unsubscribed", "complained"];

function KpiPage() {
  const { id } = Route.useParams();
  const fetchKpis = useServerFn(getCampaignKpis);
  const [filter, setFilter] = useState("all");
  const campaign = useQuery({ queryKey: ["campaign-name", id], queryFn: async () => (await gy(supabase).from("guny_campaigns").select("name,subject,sent_at").eq("id", id).maybeSingle()).data });
  const q = useQuery({ queryKey: ["kpi", id], queryFn: () => fetchKpis({ data: { campaignId: id } }) });
  const events = (q.data?.events ?? []).filter((e) => filter === "all" || e.event === filter);

  return (
    <div className="min-h-screen">
      <AppHeader />
      <main className="mx-auto max-w-6xl space-y-8 px-5 py-8">
        <Link to="/guny/dashboard" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Tableau de bord</Link>
        <section className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-4">
          <div className="min-w-0">
            <p className="text-sm text-muted-foreground">Studio KPI</p>
            <h1 className="truncate font-display text-4xl">{campaign.data?.name ?? "Campagne"}</h1>
            {campaign.data && <p className="truncate text-sm text-muted-foreground">{campaign.data.subject}</p>}
          </div>
          <Button variant="outline" onClick={() => q.refetch()} disabled={q.isFetching}>{q.isFetching ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Actualiser</Button>
        </section>

        {q.isLoading ? <p className="text-muted-foreground">Chargement des statistiques Mailgun…</p>
          : q.data?.error ? <p className="rounded-2xl border bg-card p-6 text-sm text-destructive">{q.data.error}</p>
          : q.data?.kpis && <>
            <KpiCards k={q.data.kpis} />
            {q.data.kpis.accepted === 0 && <p className="text-sm text-muted-foreground">Aucune statistique pour cette campagne. Seules les campagnes envoyées après l'activation du suivi sont mesurées ; les chiffres peuvent mettre quelques minutes à apparaître.</p>}
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-semibold">Journal des destinataires</h2>
                <div className="flex flex-wrap gap-1">
                  {FILTERS.map((f) => <Button key={f} size="sm" variant={filter === f ? "default" : "ghost"} onClick={() => setFilter(f)}>{f === "all" ? "Tous" : LABELS[f]}</Button>)}
                </div>
              </div>
              {events.length === 0 ? <p className="rounded-2xl border bg-card p-6 text-sm text-muted-foreground">Aucun événement.</p> : (
                <div className="divide-y rounded-2xl border bg-card text-sm">
                  {events.map((e) => (
                    <div key={e.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 p-3 sm:grid-cols-[minmax(0,1fr)_8rem_10rem]">
                      <div className="min-w-0"><div className="truncate font-medium">{e.recipient}</div>{e.detail && <div className="truncate text-xs text-muted-foreground">{e.detail}</div>}</div>
                      <span className="text-xs sm:text-sm">{LABELS[e.event] ?? e.event}</span>
                      <span className="hidden text-xs text-muted-foreground sm:block">{new Date(e.time).toLocaleString("fr-FR")}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>}
      </main>
    </div>
  );
}
