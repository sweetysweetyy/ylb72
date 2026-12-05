import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Plus, Trash2, Mail, CheckCircle2, Send, Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/guny/components/ui/button";
import { Badge } from "@/guny/components/ui/badge";
import { AppHeader } from "@/guny/components/AppHeader";
import { supabase } from "@/integrations/supabase/client";
import { campaignsQuery, templatesQuery, profileQuery } from "@/guny/lib/queries";
import { newCampaignDraft } from "@/guny/lib/campaigns";
import { templateCopy } from "@/guny/lib/templates";
import { gy } from "@/guny/lib/db";

export const Route = createFileRoute("/_authenticated/guny/dashboard")({
  head: () => ({ meta: [{ title: "Tableau de bord — Mailcraft" }, { name: "description", content: "Vos modèles et campagnes." }, { property: "og:title", content: "Tableau de bord — Mailcraft" }, { property: "og:description", content: "Vos modèles et campagnes." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(templatesQuery),
      context.queryClient.ensureQueryData(campaignsQuery),
      context.queryClient.ensureQueryData(profileQuery),
    ]),
  component: Dashboard,
});

const STATUS: Record<string, { label: string; cls: string }> = {
  draft: { label: "Brouillon", cls: "bg-muted text-muted-foreground" },
  sending: { label: "En cours", cls: "bg-accent text-accent-foreground" },
  sent: { label: "Envoyée", cls: "bg-accent text-accent-foreground" },
  partial: { label: "Partielle", cls: "bg-secondary text-secondary-foreground" },
  failed: { label: "Échec", cls: "bg-destructive text-destructive-foreground" },
};
const fmt = (d: string) => new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function Dashboard() {
  const { data: templates } = useSuspenseQuery(templatesQuery);
  const { data: campaigns } = useSuspenseQuery(campaignsQuery);
  const { data: profile } = useSuspenseQuery(profileQuery);
  const qc = useQueryClient();
  const navigate = useNavigate();

  const create = useMutation({
    mutationFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error("Connectez-vous pour créer un modèle.");
      const { data, error } = await gy(supabase).from("guny_templates").insert({ user_id: u.user.id, name: "Nouvel email" }).select("id").single();
      if (error) throw error;
      return data.id;
    },
    onSuccess: (id) => { qc.invalidateQueries({ queryKey: ["templates"] }); navigate({ to: "/guny/studio/$id", params: { id } }); },
    onError: () => toast.error("Impossible de créer le modèle"),
  });
  const createCampaign = useMutation({
    mutationFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error("Connectez-vous pour créer une campagne.");
      const { data, error } = await gy(supabase).from("guny_campaigns").insert(newCampaignDraft(u.user.id, profile)).select("id").single();
      if (error) throw error;
      return data.id;
    },
    onSuccess: async (id) => { await qc.invalidateQueries({ queryKey: ["campaigns"] }); navigate({ to: "/guny/campaign/$id", params: { id } }); },
    onError: () => toast.error("Impossible de créer la campagne"),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => { const { error } = await gy(supabase).from("guny_templates").delete().eq("id", id); if (error) throw error; },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["templates"] }),
  });

  const totalSent = campaigns.reduce((n, c) => n + c.sent_count, 0);

  const duplicate = useMutation({
    mutationFn: async (id: string) => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error("Connectez-vous pour dupliquer un modèle.");
      const { data: original, error: readError } = await gy(supabase).from("guny_templates").select("*").eq("id", id).single();
      if (readError) throw readError;
      const { data, error } = await gy(supabase).from("guny_templates").insert(templateCopy(original, u.user.id)).select("id").single();
      if (error) throw error;
      return data.id;
    },
    onSuccess: (id) => { qc.invalidateQueries({ queryKey: ["templates"] }); toast.success("Modèle dupliqué"); navigate({ to: "/guny/studio/$id", params: { id } }); },
    onError: () => toast.error("Impossible de dupliquer le modèle"),
  });

  return (
    <div className="min-h-screen">
      <AppHeader />
      <main className="mx-auto max-w-6xl space-y-10 px-5 py-8">
        <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm text-muted-foreground">Bonjour {profile?.display_name ?? ""}</p>
            <h1 className="font-display text-4xl md:text-5xl">Votre studio</h1>
          </div>
          <div className="flex flex-wrap gap-2"><Button size="lg" variant="outline" onClick={() => createCampaign.mutate()} disabled={createCampaign.isPending}><Plus className="size-4" /> Nouvelle campagne</Button><Button size="lg" onClick={() => create.mutate()} disabled={create.isPending}><Plus className="size-4" /> Nouvel email</Button></div>
        </section>

        <section className="grid grid-cols-3 gap-3">
          {[{ k: "Modèles", v: templates.length }, { k: "Campagnes", v: campaigns.length }, { k: "Emails envoyés", v: totalSent }].map((s) => (
            <div key={s.k} className="rounded-2xl border bg-card p-4 md:p-5">
              <div className="font-display text-3xl md:text-4xl">{s.v}</div>
              <div className="text-xs text-muted-foreground md:text-sm">{s.k}</div>
            </div>
          ))}
        </section>

        <section>
          <h2 className="mb-3 text-lg font-semibold">Modèles</h2>
          {templates.length === 0 ? (
            <button onClick={() => create.mutate()} className="flex w-full flex-col items-center gap-2 rounded-2xl border-2 border-dashed p-10 text-muted-foreground hover:border-primary hover:text-foreground">
              <Mail className="size-6" /> Créez votre premier email avec l'IA
            </button>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {templates.map((t) => (
                <div key={t.id} className="group relative rounded-2xl border bg-card p-5 transition hover:shadow-soft">
                  <Link to="/guny/studio/$id" params={{ id: t.id }} className="absolute inset-0" aria-label={`Ouvrir ${t.name}`} />
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="min-w-0 truncate font-medium">{t.name}</h3>
                    <Button variant="ghost" size="icon" className="relative z-10 size-8 shrink-0" aria-label={`Dupliquer ${t.name}`} title="Dupliquer" disabled={duplicate.isPending} onClick={() => duplicate.mutate(t.id)}><Copy className="size-4" /></Button>
                    <Button variant="ghost" size="icon" className="relative z-10 size-8 shrink-0" aria-label="Supprimer"
                      onClick={() => confirm("Supprimer ce modèle ?") && remove.mutate(t.id)}><Trash2 className="size-4" /></Button>
                  </div>
                  <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
                    {t.validated ? <Badge className="bg-accent text-accent-foreground"><CheckCircle2 className="size-3" /> Validé</Badge> : <Badge variant="secondary">{t.step === "texts" ? "Rédaction" : "Design"}</Badge>}
                    <span>{fmt(t.updated_at)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section>
          <h2 className="mb-3 text-lg font-semibold">Campagnes</h2>
          {campaigns.length === 0 ? (
            <p className="rounded-2xl border bg-card p-6 text-sm text-muted-foreground">Aucune campagne pour l'instant.</p>
          ) : (
            <div className="divide-y rounded-2xl border bg-card">
              {campaigns.map((c) => {
                const st = STATUS[c.status] ?? { label: "Brouillon", cls: "bg-muted text-muted-foreground" };
                return (
                  <div key={c.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-4">
                    <div className="min-w-0">
                      <div className="truncate font-medium"><Link to={c.status === "draft" ? "/guny/campaign/$id" : "/guny/kpi/$id"} params={{ id: c.id }} className="hover:underline">{c.name}</Link></div>
                      <div className="truncate text-xs text-muted-foreground">{c.subject} · {c.recipients.length} destinataires · {fmt(c.sent_at ?? c.created_at)}</div>
                      {c.error && <div className="truncate text-xs text-destructive">{c.error}</div>}
                    </div>
                    <div className="flex items-center gap-2">
                      {c.status === "draft" && <Button variant="ghost" size="sm" asChild><Link to="/guny/campaign/$id" params={{ id: c.id }}>Reprendre</Link></Button>}
                      {c.status !== "draft" && <Button variant="ghost" size="sm" asChild><Link to="/guny/kpi/$id" params={{ id: c.id }}>KPI</Link></Button>}
                      <span className="hidden text-sm sm:inline"><Send className="mr-1 inline size-3" />{c.sent_count}</span>
                      <span className={`rounded-full px-2.5 py-0.5 text-xs ${st.cls}`}>{st.label}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
