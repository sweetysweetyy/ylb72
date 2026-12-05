import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, LayoutTemplate, Loader2, Mail, Plus, Sparkles, Trash2 } from "lucide-react";
import { AppHeader } from "@/guny/components/AppHeader";
import { Button } from "@/guny/components/ui/button";
import { Badge } from "@/guny/components/ui/badge";
import { Input } from "@/guny/components/ui/input";
import { Textarea } from "@/guny/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/guny/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { campaignQuery, templatesQuery } from "@/guny/lib/queries";
import { generateDesign } from "@/guny/lib/ai.functions";
import { newCampaignEmail } from "@/guny/lib/campaign-emails";
import { gy } from "@/guny/lib/db";

export const Route = createFileRoute("/_authenticated/guny/campaign/$id")({
  head: () => ({ meta: [{ title: "Campagne — Mailcraft" }, { name: "description", content: "Les emails de votre campagne." }, { property: "og:title", content: "Campagne — Mailcraft" }, { property: "og:description", content: "Les emails de votre campagne." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  loader: async ({ context, params }) => {
    const [c] = await Promise.all([context.queryClient.ensureQueryData(campaignQuery(params.id)), context.queryClient.ensureQueryData(templatesQuery)]);
    if (!c) throw notFound();
  },
  notFoundComponent: () => <div className="p-10 text-center">Campagne introuvable. <Link to="/guny/dashboard" className="underline">Retour</Link></div>,
  errorComponent: () => <div className="p-10 text-center">La campagne n'a pas pu être chargée. <Link to="/guny/dashboard" className="underline">Retour</Link></div>,
  component: CampaignPage,
});

const STATUS: Record<string, string> = { draft: "Brouillon", sending: "En cours", sent: "Envoyé", partial: "Partiel", failed: "Échec" };

function CampaignPage() {
  const { id } = Route.useParams();
  const { data } = useSuspenseQuery(campaignQuery(id));
  const { data: templates } = useSuspenseQuery(templatesQuery);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const gen = useServerFn(generateDesign);
  const [open, setOpen] = useState<null | "ai" | "template">(null);
  const [prompt, setPrompt] = useState("");
  const [name, setName] = useState(data?.campaign.name ?? "");
  if (!data) return null;
  const { campaign, emails } = data;
  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: ["campaign-detail", id] }), qc.invalidateQueries({ queryKey: ["campaigns"] })]);

  async function insertEmail(title: string, design: unknown, templateId: string | null) {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) throw new Error("Connectez-vous pour ajouter un email.");
    const order = emails.reduce((m, e) => Math.max(m, e.order_index + 1), 0);
    const { data: row, error } = await gy(supabase).from("guny_campaign_emails").insert(newCampaignEmail(campaign.id, u.user.id, campaign, title, design, order, templateId)).select("id").single();
    if (error) throw new Error("Impossible d’ajouter l’email.");
    return row.id;
  }
  const onAdded = async (emailId: string) => { await refresh(); setOpen(null); setPrompt(""); navigate({ to: "/guny/email/$id", params: { id: emailId } }); };

  const fromAi = useMutation({
    mutationFn: async () => {
      const r = await gen({ data: { prompt } });
      if (r.error || !r.design) throw new Error(r.error ?? "La génération a échoué");
      return insertEmail(prompt.slice(0, 60), r.design, null);
    },
    onSuccess: onAdded, onError: (e) => toast.error(e.message),
  });
  const fromTemplate = useMutation({
    mutationFn: async (templateId: string) => {
      const { data: t, error } = await gy(supabase).from("guny_templates").select("id,name,design").eq("id", templateId).single();
      if (error) throw new Error("Modèle introuvable.");
      return insertEmail(t.name, t.design, t.id);
    },
    onSuccess: onAdded, onError: (e) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: async (emailId: string) => { const { error } = await gy(supabase).from("guny_campaign_emails").delete().eq("id", emailId).eq("status", "draft"); if (error) throw error; },
    onSuccess: refresh, onError: () => toast.error("Suppression impossible"),
  });
  async function rename() {
    if (!name.trim() || name === campaign.name) return;
    const { error } = await gy(supabase).from("guny_campaigns").update({ name: name.trim().slice(0, 120) }).eq("id", campaign.id);
    if (error) toast.error("Renommage impossible"); else void refresh();
  }

  return (
    <div className="min-h-screen">
      <AppHeader />
      <main className="mx-auto max-w-5xl space-y-8 px-5 py-8">
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
          <Button variant="ghost" size="icon" asChild><Link to="/guny/dashboard" aria-label="Retour"><ArrowLeft className="size-4" /></Link></Button>
          <Input value={name} onChange={(e) => setName(e.target.value)} onBlur={() => void rename()} aria-label="Nom de la campagne" className="border-transparent bg-transparent font-display text-3xl md:text-4xl h-auto" />
        </div>
        <p className="text-sm text-muted-foreground">{campaign.recipients.length} destinataires · chaque email est indépendant et peut être utilisé dans vos scénarios.</p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setOpen("ai")}><Sparkles className="size-4" /> Créer un email avec l’IA</Button>
          <Button variant="outline" onClick={() => setOpen("template")}><LayoutTemplate className="size-4" /> Importer depuis le Studio Template</Button>
        </div>
        <section>
          <h2 className="mb-3 text-lg font-semibold">Emails de la campagne</h2>
          {emails.length === 0 ? (
            <p className="rounded-2xl border-2 border-dashed p-10 text-center text-muted-foreground"><Mail className="mx-auto mb-2 size-6" />Aucun email pour l’instant. Créez-en un avec l’IA ou importez un modèle.</p>
          ) : (
            <div className="divide-y rounded-2xl border bg-card">
              {emails.map((e, i) => (
                <div key={e.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-4">
                  <div className="min-w-0">
                    <Link to="/guny/email/$id" params={{ id: e.id }} className="block truncate font-medium hover:underline">{i + 1}. {e.name}</Link>
                    <div className="truncate text-xs text-muted-foreground">{e.subject || "Objet à rédiger"}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="secondary">{STATUS[e.status] ?? e.status}</Badge>
                    {e.status !== "draft" && <Button variant="ghost" size="sm" asChild><Link to="/guny/kpi/$id" params={{ id: campaign.id }}>KPI</Link></Button>}
                    <Button variant="ghost" size="sm" asChild><Link to="/guny/email/$id" params={{ id: e.id }}>{e.status === "draft" ? "Éditer" : "Voir"}</Link></Button>
                    {e.status === "draft" && <Button variant="ghost" size="icon" className="size-8" aria-label={`Supprimer ${e.name}`} onClick={() => confirm("Supprimer cet email ?") && remove.mutate(e.id)}><Trash2 className="size-4" /></Button>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
      <Dialog open={open === "ai"} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Créer un email avec l’IA</DialogTitle></DialogHeader>
          <Textarea rows={5} maxLength={2000} value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="Ex : relance chaleureuse pour les clients qui n’ont pas encore commandé, couleurs vert sauge" aria-label="Description de l’email" />
          <Button disabled={prompt.trim().length < 3 || fromAi.isPending} onClick={() => fromAi.mutate()}>{fromAi.isPending ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Générer l’email</Button>
        </DialogContent>
      </Dialog>
      <Dialog open={open === "template"} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Importer un modèle du Studio</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">Une copie indépendante est ajoutée : modifier le modèle plus tard ne change pas cet email.</p>
          {templates.length === 0 ? <p className="text-sm">Aucun modèle. <Link to="/guny/dashboard" className="underline">Créez-en un dans le Studio</Link>.</p> : (
            <div className="max-h-80 space-y-2 overflow-auto">
              {templates.map((t) => (
                <button key={t.id} disabled={fromTemplate.isPending} onClick={() => fromTemplate.mutate(t.id)} className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-lg border p-3 text-left hover:border-primary disabled:opacity-50">
                  <span className="truncate font-medium">{t.name}</span>
                  {t.validated ? <Badge className="bg-accent text-accent-foreground">Enregistré</Badge> : <Badge variant="secondary">Brouillon</Badge>}
                </button>
              ))}
            </div>
          )}
          {fromTemplate.isPending && <p className="flex items-center gap-2 text-sm"><Loader2 className="size-4 animate-spin" /> Import…</p>}
        </DialogContent>
      </Dialog>
    </div>
  );
}
