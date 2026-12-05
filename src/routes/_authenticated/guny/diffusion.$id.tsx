import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { listsQuery } from "@/guny/lib/contacts";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AppHeader } from "@/guny/components/AppHeader";
import { Button } from "@/guny/components/ui/button";
import { Input } from "@/guny/components/ui/input";
import { Label } from "@/guny/components/ui/label";
import { Badge } from "@/guny/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/guny/components/ui/dialog";
import { DiffusionCanvas } from "@/guny/components/studio/DiffusionCanvas";
import { workflowQuery, diffusionQuery } from "@/guny/lib/diffusion-queries";
import { saveWorkflow, setWorkflowStatus, generateWorkflow, activateWorkflow } from "@/guny/lib/diffusion.functions";
import { graphSchema, graphErrors, emptyGraph, FLOW_STATUS, NODE_LABELS, type Graph, type FlowNode } from "@/guny/lib/diffusion";

type AddType = "email" | "delay" | "clicked" | "opened" | "end";
const ADDABLE: AddType[] = ["email", "delay", "clicked", "opened", "end"];
const selectCls = "h-9 w-full rounded-md border border-input bg-background px-2 text-sm";

export const Route = createFileRoute("/_authenticated/guny/diffusion/$id")({
  loader: async ({ context, params }) => {
    const [flow] = await Promise.all([context.queryClient.ensureQueryData(workflowQuery(params.id)), context.queryClient.ensureQueryData(diffusionQuery)]);
    return { name: flow.workflow.name };
  },
  head: ({ loaderData }) => ({
    meta: [
      { title: `${loaderData?.name ?? "Scénario"} · Diffusion — Mailcraft` },
      { name: "description", content: "Éditeur de scénario de diffusion automatisée." },
      { property: "og:title", content: `${loaderData?.name ?? "Scénario"} · Diffusion — Mailcraft` },
      { property: "og:description", content: "Éditeur de scénario de diffusion automatisée." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: WorkflowPage,
  errorComponent: ({ error }) => <div className="p-8">{error instanceof Error ? error.message : "Erreur"} <Link to="/guny/diffusion" className="underline">Retour</Link></div>,
  notFoundComponent: () => <div className="p-8">Scénario introuvable. <Link to="/guny/diffusion" className="underline">Retour</Link></div>,
});

/** Insert a node after `afterId`, keeping the graph connected (conditions send both branches to the old target). */
function insertNode(g: Graph, afterId: string, type: AddType, branch?: "yes" | "no"): { graph: Graph; id: string } {
  const after = g.nodes.find((n) => n.id === afterId) ?? g.nodes.find((n) => n.type === "start");
  if (!after) return { graph: g, id: afterId };
  const id = `${type}-${Date.now().toString(36)}`;
  const lastEmail = [...g.nodes].reverse().find((n) => n.type === "email");
  const node: FlowNode = { id, type, label: NODE_LABELS[type], emailId: "", campaignId: "", referenceNodeId: type === "clicked" || type === "opened" ? lastEmail?.id ?? "" : "", delayHours: type === "email" || type === "end" ? 0 : 24, x: Math.max(0, after.x + (branch === "yes" ? -140 : branch === "no" ? 140 : 0)), y: Math.min(10000, after.y + 170) };
  const out = g.edges.filter((e) => e.source === after.id);
  const picked = branch ? out.find((e) => e.branch === branch) : (out.find((e) => e.branch !== "yes") ?? out[0]);
  const target = after.type === "end" ? null : picked?.target ?? null;
  // Shift nodes below to make room.
  const nodes = g.nodes.map((n) => (n.y > after.y && n.id !== after.id ? { ...n, y: Math.min(10000, n.y + 170) } : n));
  let edges = g.edges;
  if (after.type !== "end") edges = branch
    ? (picked ? edges.map((e) => (e.id === picked.id ? { ...e, target: id } : e)) : [...edges, { id: `${after.id}-${branch}`, source: after.id, target: id, branch }])
    : edges.map((e) => (e.source === after.id && e.target === target ? { ...e, target: id } : e));
  if (type !== "end" && target) {
    const branches: ("next" | "yes" | "no")[] = type === "clicked" || type === "opened" ? ["yes", "no"] : ["next"];
    edges = [...edges, ...branches.map((b) => ({ id: `${id}-${b}`, source: id, target, branch: b }))];
  }
  return { graph: { nodes: [...nodes, node], edges }, id };
}

/** Point a condition's yes/no branch to another node. */
function setBranch(g: Graph, source: string, branch: "yes" | "no", target: string): Graph {
  const rest = g.edges.filter((e) => !(e.source === source && e.branch === branch));
  return { ...g, edges: target ? [...rest, { id: `${source}-${branch}`, source, target, branch }] : rest };
}

/** Remove a node and reconnect its incoming edges to its first outgoing target. */
function removeNode(g: Graph, id: string): Graph {
  const out = g.edges.filter((e) => e.source === id);
  const target = (out.find((e) => e.branch !== "yes") ?? out[0])?.target;
  const edges = g.edges.filter((e) => e.source !== id).flatMap((e) => (e.target === id ? (target ? [{ ...e, target }] : []) : [e]));
  return { nodes: g.nodes.filter((n) => n.id !== id).map((n) => (n.referenceNodeId === id ? { ...n, referenceNodeId: "" } : n)), edges };
}

function WorkflowPage() {
  const { id } = Route.useParams();
  const { data } = useSuspenseQuery(workflowQuery(id));
  const { data: lib } = useSuspenseQuery(diffusionQuery);
  const qc = useQueryClient();
  const flow = data.workflow;
  const parsed = graphSchema.safeParse(flow.graph);
  const [name, setName] = useState(flow.name);
  const [description] = useState(flow.description ?? "");
  const [graph, setGraph] = useState<Graph>(parsed.success ? parsed.data : emptyGraph());
  const [selected, setSelected] = useState<string | null>(null);
  const [prompt, setPrompt] = useState("");
  const [activateOpen, setActivateOpen] = useState(false);
  const [audience, setAudience] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const contactLists = useQuery(listsQuery);
  const locked = flow.status !== "draft";
  const campaigns = lib.campaigns;
  const campaignEmails = lib.emails;
  const groupedEmails = campaigns.map((c) => ({ campaign: c, emails: campaignEmails.filter((e) => e.campaign_id === c.id) })).filter((g) => g.emails.length > 0);
  const audiences = campaigns.filter((c) => c.recipients.length > 0);
  const refresh = () => { qc.invalidateQueries({ queryKey: ["diffusion-workflow", id] }); qc.invalidateQueries({ queryKey: ["diffusion"] }); };

  const saveFn = useServerFn(saveWorkflow), statusFn = useServerFn(setWorkflowStatus), genFn = useServerFn(generateWorkflow), activateFn = useServerFn(activateWorkflow);
  const save = useMutation({ mutationFn: saveFn, onSuccess: () => { toast.success("Scénario enregistré"); refresh(); }, onError: (e) => toast.error(e.message) });
  const status = useMutation({ mutationFn: statusFn, onSuccess: refresh, onError: (e) => toast.error(e.message) });
  const gen = useMutation({ mutationFn: genFn, onSuccess: (res) => { const r = res as { graph: Graph | null; error: string | null }; if (r.graph) { setGraph(r.graph); setSelected(null); toast.success("Scénario généré, pensez à sauvegarder"); } else toast.error(r.error ?? "Échec de la génération"); }, onError: (e) => toast.error(e.message) });
  const activate = useMutation({
    mutationFn: async () => { await saveFn({ data: { id, name, description, graph } }); return activateFn({ data: { id, ...(audience.startsWith("l:") ? { contactListId: audience.slice(2) } : { audienceCampaignId: audience.slice(2) }), startsAt: new Date(startsAt).toISOString() } }); },
    onSuccess: (r) => { toast.success(`${r.count} prospect(s) inscrit(s)`); setActivateOpen(false); refresh(); },
    onError: (e) => toast.error(e.message),
  });

  const errors = graphErrors(graph);
  const node = graph.nodes.find((n) => n.id === selected) ?? null;
  const emails = graph.nodes.filter((n) => n.type === "email");
  const update = (patch: Partial<FlowNode>) => node && setGraph((g) => ({ ...g, nodes: g.nodes.map((n) => (n.id === node.id ? { ...n, ...patch } : n)) }));
  const add = (type: AddType) => { const r = insertNode(graph, selected ?? "start", type); setGraph(r.graph); setSelected(r.id); };
  const counts = data.executions.reduce<Record<string, number>>((acc, e) => { acc[e.status] = (acc[e.status] ?? 0) + 1; return acc; }, {});
  const nodeLabel = (nid: string) => graph.nodes.find((n) => n.id === nid)?.label ?? nid;

  return (
    <div className="min-h-screen bg-background">
      <AppHeader />
      <main className="mx-auto max-w-7xl space-y-4 p-6">
        <div className="flex flex-wrap items-center gap-3">
          <Link to="/guny/diffusion" className="text-sm underline">← Hub diffusion</Link>
          <Input aria-label="Titre du scénario" value={name} onChange={(e) => setName(e.target.value)} disabled={locked} className="max-w-md font-medium" />
          <Badge variant={flow.status === "active" ? "default" : "secondary"}>{FLOW_STATUS[flow.status] ?? flow.status}</Badge>
          <div className="ml-auto flex gap-2">
            {!locked && <Button variant="outline" disabled={save.isPending || !name.trim()} onClick={() => save.mutate({ data: { id, name, description, graph } })}>Sauvegarder</Button>}
            {!locked && <Button disabled={errors.length > 0} onClick={() => setActivateOpen(true)}>Activer</Button>}
            {flow.status === "active" && <Button variant="outline" disabled={status.isPending} onClick={() => status.mutate({ data: { id, status: "paused" } })}>Mettre en pause</Button>}
            {flow.status === "paused" && <Button disabled={status.isPending} onClick={() => status.mutate({ data: { id, status: "active" } })}>Reprendre</Button>}
          </div>
        </div>

        {!locked && (
          <div className="flex gap-2">
            <Input value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="Ex. : envoie l'email de bienvenue, attends 2 jours, relance ceux qui n'ont pas ouvert…" />
            <Button disabled={gen.isPending || prompt.trim().length < 3} onClick={() => gen.mutate({ data: { prompt, graph } })}>{gen.isPending ? "Génération…" : "Générer avec l'IA"}</Button>
          </div>
        )}

        {locked ? (
          <section className="grid gap-3 rounded-md border p-4 sm:grid-cols-4">
            <div><p className="text-xs text-muted-foreground">Prospects inscrits</p><p className="text-2xl font-semibold">{data.executions.length}</p></div>
            {Object.entries(counts).map(([s, n]) => <div key={s}><p className="text-xs text-muted-foreground">{FLOW_STATUS[s] ?? s}</p><p className="text-2xl font-semibold">{n}</p></div>)}
          </section>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted-foreground">Ajouter après {node ? `« ${node.label} »` : "le départ"} :</span>
            {ADDABLE.map((t) => <Button key={t} size="sm" variant="outline" onClick={() => add(t)}>{NODE_LABELS[t]}</Button>)}
          </div>
        )}

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
          <DiffusionCanvas graph={graph} selected={selected} onSelect={setSelected} disabled={locked}
            onMove={(nid, x, y) => setGraph((g) => ({ ...g, nodes: g.nodes.map((n) => (n.id === nid ? { ...n, x, y } : n)) }))} />
          <aside className="space-y-3 rounded-md border p-4">
            {!node ? <p className="text-sm text-muted-foreground">Sélectionnez une étape pour la régler.</p> : (
              <>
                <p className="text-xs text-muted-foreground">{NODE_LABELS[node.type]}</p>
                <div className="space-y-1"><Label htmlFor="n-label">Nom</Label><Input id="n-label" value={node.label} disabled={locked} onChange={(e) => update({ label: e.target.value.slice(0, 120) })} /></div>
                {node.type === "email" && (
                  <div className="space-y-1"><Label htmlFor="n-camp">Email (campagne)</Label>
                    <select id="n-camp" className={selectCls} value={node.emailId || (node.campaignId ? `legacy:${node.campaignId}` : "")} disabled={locked} onChange={(e) => {
                      const val = e.target.value;
                      if (!val) { update({ emailId: "", campaignId: "" }); return; }
                      if (val.startsWith("legacy:")) { update({ emailId: "", campaignId: val.slice(7) }); return; }
                      const picked = campaignEmails.find((em) => em.id === val);
                      update({ emailId: val, campaignId: picked?.campaign_id ?? "" });
                    }}>
                      <option value="">Choisir…</option>
                      {!node.emailId && node.campaignId && (() => {
                        const legacy = campaigns.find((c) => c.id === node.campaignId);
                        return <option value={`legacy:${node.campaignId}`}>{legacy ? `${legacy.name} (ancien lien)` : "Campagne liée (ancien lien)"}</option>;
                      })()}
                      {groupedEmails.map(({ campaign, emails: list }) => (
                        <optgroup key={campaign.id} label={campaign.name}>
                          {list.map((em) => <option key={em.id} value={em.id}>{em.name || em.subject}</option>)}
                        </optgroup>
                      ))}
                    </select></div>
                )}
                {(node.type === "delay" || node.type === "clicked" || node.type === "opened") && (
                  <div className="space-y-1"><Label htmlFor="n-delay">{node.type === "delay" ? "Délai (heures)" : "Délai d'observation (heures)"}</Label>
                    <Input id="n-delay" type="number" min={1} max={8760} value={node.delayHours} disabled={locked} onChange={(e) => update({ delayHours: Math.min(8760, Math.max(0, Number(e.target.value) || 0)) })} /></div>
                )}
                {(node.type === "clicked" || node.type === "opened") && (
                  <div className="space-y-1"><Label htmlFor="n-ref">Email observé</Label>
                    <select id="n-ref" className={selectCls} value={node.referenceNodeId} disabled={locked} onChange={(e) => update({ referenceNodeId: e.target.value })}>
                      <option value="">Choisir…</option>{emails.map((n) => <option key={n.id} value={n.id}>{n.label}</option>)}
                    </select></div>
                )}
                {(node.type === "clicked" || node.type === "opened") && (["yes", "no"] as const).map((b) => {
                  const cur = graph.edges.find((e) => e.source === node.id && e.branch === b)?.target ?? "";
                  return (
                    <div key={b} className="space-y-1 rounded-md border p-2">
                      <Label htmlFor={`n-${b}`}>{b === "yes" ? "Si Oui, aller à" : "Si Non, aller à"}</Label>
                      <select id={`n-${b}`} className={selectCls} value={cur} disabled={locked} onChange={(e) => setGraph((g) => setBranch(g, node.id, b, e.target.value))}>
                        <option value="">Choisir…</option>{graph.nodes.filter((n) => n.id !== node.id && n.type !== "start").map((n) => <option key={n.id} value={n.id}>{n.label || NODE_LABELS[n.type]}</option>)}
                      </select>
                      {!locked && <div className="flex flex-wrap gap-1 pt-1">{ADDABLE.map((t) => <Button key={t} size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => { const r = insertNode(graph, node.id, t, b); setGraph(r.graph); setSelected(r.id); }}>+ {NODE_LABELS[t]}</Button>)}</div>}
                    </div>
                  );
                })}
                {!locked && node.type !== "start" && <Button variant="destructive" size="sm" onClick={() => { setGraph((g) => removeNode(g, node.id)); setSelected(null); }}>Supprimer l'étape</Button>}
              </>
            )}
          </aside>
        </div>

        {!locked && errors.length > 0 && <ul className="list-disc pl-5 text-sm text-destructive">{errors.map((e) => <li key={e}>{e}</li>)}</ul>}

        {locked && data.executions.length > 0 && (
          <div className="overflow-auto rounded-md border">
            <table className="w-full text-sm">
              <thead className="bg-muted text-left"><tr><th className="p-2">Prospect</th><th className="p-2">Étape</th><th className="p-2">Statut</th><th className="p-2">Prochaine évaluation</th></tr></thead>
              <tbody>{data.executions.slice(0, 100).map((e) => <tr key={e.id} className="border-t"><td className="p-2">{e.recipient}</td><td className="p-2">{nodeLabel(e.current_node_id)}</td><td className="p-2">{FLOW_STATUS[e.status] ?? e.status}</td><td className="p-2">{new Date(e.next_evaluation_at).toLocaleString("fr-FR")}</td></tr>)}</tbody>
            </table>
          </div>
        )}
      </main>

      <Dialog open={activateOpen} onOpenChange={setActivateOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Activer le scénario</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1"><Label htmlFor="a-aud">Audience (liste de diffusion ou campagne)</Label>
              <select id="a-aud" className={selectCls} value={audience} onChange={(e) => setAudience(e.target.value)}>
                <option value="">Choisir…</option>{(contactLists.data ?? []).length > 0 && <optgroup label="Listes de diffusion">{(contactLists.data ?? []).map((l) => <option key={l.id} value={`l:${l.id}`}>{l.name} ({l.count})</option>)}</optgroup>}<optgroup label="Campagnes">{audiences.map((c) => <option key={c.id} value={`c:${c.id}`}>{c.name} ({c.recipients.length})</option>)}</optgroup>
              </select></div>
            <div className="space-y-1"><Label htmlFor="a-start">Démarrage</Label><Input id="a-start" type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} /></div>
          </div>
          <DialogFooter><Button disabled={!audience || !startsAt || activate.isPending} onClick={() => activate.mutate()}>{activate.isPending ? "Activation…" : "Lancer"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
