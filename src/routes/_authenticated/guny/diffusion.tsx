import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CalendarClock, GitBranch, Pencil, Plus, X, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { AppHeader } from "@/guny/components/AppHeader";
import { Button } from "@/guny/components/ui/button";
import { Input } from "@/guny/components/ui/input";
import { Label } from "@/guny/components/ui/label";
import { diffusionQuery } from "@/guny/lib/diffusion-queries";
import { saveSchedule, cancelSchedule, saveWorkflow } from "@/guny/lib/diffusion.functions";
import { emptyGraph, FLOW_STATUS } from "@/guny/lib/diffusion";
import { useNavigate } from "@tanstack/react-router";
import { importedRouteHead } from "@/lib/imported-route-head";

// Parent only hosts nested content; the overview is a separate index route.
export const Route = createFileRoute("/_authenticated/guny/diffusion")({ head: () => importedRouteHead({}, "Studio Diffusion — Mailcraft"), component: Outlet });

export function DiffusionOverview() {
  const { data } = useSuspenseQuery(diffusionQuery);
  const navigate = useNavigate(), qc = useQueryClient();
  const [tab, setTab] = useState<"schedules" | "flows">("schedules");
  const [form, setForm] = useState({ id: "", campaignId: "", emailId: "", title: "", subject: "", html: "", date: "" });
  const saveFn = useServerFn(saveSchedule), cancelFn = useServerFn(cancelSchedule), createFn = useServerFn(saveWorkflow);
  const refresh = () => qc.invalidateQueries({ queryKey: ["diffusion"] });
  const save = useMutation({ mutationFn: () => saveFn({ data: { ...(form.id ? { id: form.id } : {}), campaignId: form.campaignId, ...(form.emailId ? { emailId: form.emailId } : {}), title: form.title, scheduledAt: new Date(form.date).toISOString() } }), onSuccess: () => { refresh(); setForm(f => ({ ...f, id: "", date: "" })); toast.success("Envoi planifié"); }, onError: e => toast.error(e.message) });
  const cancel = useMutation({ mutationFn: (id: string) => cancelFn({ data: { id } }), onSuccess: () => { refresh(); toast.success("Envoi annulé"); }, onError: e => toast.error(e.message) });
  const create = useMutation({ mutationFn: () => createFn({ data: { name: "Nouveau scénario", description: "", graph: emptyGraph() } }), onSuccess: result => { refresh(); navigate({ to: "/guny/diffusion/$id", params: { id: result.id } }); }, onError: e => toast.error(e.message) });
  function chooseEmail(emailId: string) {
    const email = data.emails.find(e => e.id === emailId);
    const campaign = email ? data.campaigns.find(c => c.id === email.campaign_id) : undefined;
    setForm(f => ({ ...f, campaignId: email?.campaign_id ?? "", emailId, title: email?.name || campaign?.name || "", subject: email?.subject ?? "", html: email?.html ?? "" }));
  }
  const groupedEmails = data.campaigns.map(c => ({ campaign: c, emails: data.emails.filter(e => e.campaign_id === c.id) })).filter(g => g.emails.length > 0);
  const busy = save.isPending || cancel.isPending;
  return <div className="min-h-screen"><AppHeader /><main className="mx-auto max-w-6xl space-y-6 px-5 py-8">
    <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="font-display text-4xl">Studio Diffusion</h1><Button variant="outline" onClick={() => create.mutate()} disabled={create.isPending}>{create.isPending ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}Nouveau scénario</Button></div>
    <nav className="flex gap-2 border-b pb-3" aria-label="Diffusion"><Button variant={tab === "schedules" ? "secondary" : "ghost"} onClick={() => setTab("schedules")}><CalendarClock className="size-4" />Planifications</Button><Button variant={tab === "flows" ? "secondary" : "ghost"} onClick={() => setTab("flows")}><GitBranch className="size-4" />Scénarios</Button></nav>
    {tab === "flows" ? <section className="space-y-3">{!data.workflows.length && <p className="py-8 text-muted-foreground">Aucun scénario.</p>}{data.workflows.map(flow => <div key={flow.id} className="flex flex-wrap items-center justify-between gap-3 border-b py-4"><div className="min-w-0"><h2 className="break-words font-medium">{flow.name}</h2><span className="text-sm text-muted-foreground">{FLOW_STATUS[flow.status] ?? flow.status}</span></div><Button variant="outline" asChild><Link to="/guny/diffusion/$id" params={{ id: flow.id }}>Ouvrir<GitBranch className="size-4" /></Link></Button></div>)}</section> : <div className="grid gap-8 lg:grid-cols-[360px_minmax(0,1fr)]">
      <section className="space-y-4"><h2 className="font-display text-2xl">{form.id ? "Modifier l’envoi" : "Planifier un email"}</h2><form className="space-y-4" onSubmit={event => { event.preventDefault(); save.mutate(); }}>
        <div className="space-y-1.5"><Label htmlFor="planned-email">Email de campagne</Label><select id="planned-email" required={!form.id} className="w-full rounded-md border bg-background p-2 text-sm" value={form.emailId} onChange={event => chooseEmail(event.target.value)}><option value="">{form.id ? "Conserver l’email actuel" : "Choisir un email"}</option>{groupedEmails.map(({ campaign, emails }) => <optgroup key={campaign.id} label={`${campaign.name} · ${campaign.recipients.length} contacts`}>{emails.map(e => <option key={e.id} value={e.id}>{e.name || e.subject}</option>)}</optgroup>)}</select></div>
        <div className="space-y-1.5"><Label htmlFor="planned-title">Nom de l’envoi</Label><Input id="planned-title" required maxLength={120} value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} /></div>
        <div className="space-y-1.5"><Label htmlFor="planned-subject">Objet</Label><Input id="planned-subject" readOnly className="bg-muted" value={form.subject} placeholder="Prérempli depuis l’email choisi" /></div>
        <div className="space-y-1.5"><Label htmlFor="planned-date">Date et heure · {Intl.DateTimeFormat().resolvedOptions().timeZone}</Label><Input id="planned-date" required type="datetime-local" value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} /></div>
        <Button type="submit" disabled={busy || !form.campaignId || (!form.id && !form.emailId)}>{save.isPending ? <Loader2 className="size-4 animate-spin" /> : <CalendarClock className="size-4" />}{form.id ? "Enregistrer" : "Ajouter au planning"}</Button>
        {form.id && <Button type="button" variant="ghost" onClick={() => setForm(f => ({ ...f, id: "", date: "" }))}>Annuler la modification</Button>}
      </form>{form.html && <iframe title="Email planifié" sandbox="" srcDoc={form.html} className="h-72 w-full rounded-md border bg-card" />}{!data.campaigns.length && <Button asChild variant="outline"><Link to="/guny/dashboard">Créer une campagne</Link></Button>}</section>
      <section className="min-w-0 space-y-3"><h2 className="font-display text-2xl">Planning</h2>{!data.schedules.length && <p className="py-6 text-muted-foreground">Aucun envoi planifié.</p>}{data.schedules.map(schedule => <article key={schedule.id} className="space-y-2 rounded-md border bg-card p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><h3 className="break-words font-medium">{schedule.title}</h3><p className="break-words text-sm text-muted-foreground">{schedule.subject}</p></div><span className="text-xs font-medium">{FLOW_STATUS[schedule.status] ?? schedule.status}</span></div><div className="flex flex-wrap items-center justify-between gap-2 text-sm"><time dateTime={schedule.scheduled_at}>{new Date(schedule.scheduled_at).toLocaleString("fr-FR")}</time><span className="text-muted-foreground">{schedule.total_count ? `${schedule.sent_count} / ${schedule.total_count} envoyés` : `${schedule.sent_count} envoyés`} · {schedule.failed_count} erreurs</span></div>{schedule.error && <p role="alert" className="break-words text-sm text-destructive">{schedule.error}</p>}{schedule.status === "pending" && <div className="flex gap-1"><Button variant="ghost" size="sm" disabled={busy} onClick={() => { const d = new Date(schedule.scheduled_at); setForm({ id: schedule.id, campaignId: schedule.campaign_id, emailId: "", title: schedule.title, subject: schedule.subject, html: schedule.html, date: new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16) }); }}><Pencil className="size-4" />Modifier</Button><Button variant="ghost" size="sm" disabled={busy} onClick={() => confirm("Annuler cet envoi ?") && cancel.mutate(schedule.id)}><X className="size-4" />Annuler</Button></div>}</article>)}</section>
    </div>}
  </main></div>;
}