import { z } from "zod";

export const NODE_LABELS = { start: "Départ", email: "Email", delay: "Attente", clicked: "Clic ?", opened: "Ouverture ?", end: "Fin" };
export const nodeSchema = z.object({
  id: z.string().min(1).max(80), type: z.enum(["start", "email", "delay", "clicked", "opened", "end"]),
  label: z.string().max(120), emailId: z.string().max(80).default(""), campaignId: z.string().max(80), referenceNodeId: z.string().max(80),
  delayHours: z.number().min(0).max(8760), x: z.number().min(0).max(4000), y: z.number().min(0).max(10000),
});
export const graphSchema = z.object({ nodes: z.array(nodeSchema).max(80), edges: z.array(z.object({
  id: z.string().min(1).max(80), source: z.string().min(1).max(80), target: z.string().min(1).max(80), branch: z.enum(["next", "yes", "no"]),
})).max(160) });
export type Graph = z.infer<typeof graphSchema>;
export type FlowNode = Graph["nodes"][number];
export const emptyGraph = (): Graph => ({ nodes: [
  { id: "start", type: "start", label: "Départ", emailId: "", campaignId: "", referenceNodeId: "", delayHours: 0, x: 280, y: 30 },
  { id: "end", type: "end", label: "Fin", emailId: "", campaignId: "", referenceNodeId: "", delayHours: 0, x: 280, y: 280 },
], edges: [{ id: "start-end", source: "start", target: "end", branch: "next" }] });
export function graphErrors(graph: Graph): string[] {
  const errors: string[] = [];
  const byId = new Map(graph.nodes.map(n => [n.id, n]));
  const starts = graph.nodes.filter(n => n.type === "start");
  if (starts.length !== 1) errors.push("Un seul départ est nécessaire.");
  if (byId.size !== graph.nodes.length) errors.push("Les identifiants des nœuds doivent être uniques.");
  if (new Set(graph.edges.map(e => e.id)).size !== graph.edges.length) errors.push("Les identifiants des liaisons doivent être uniques.");
  if (!graph.nodes.some(n => n.type === "email")) errors.push("Ajoutez au moins un email.");
  for (const e of graph.edges) if (!byId.has(e.source) || !byId.has(e.target)) errors.push("Une liaison pointe vers un nœud absent.");
  for (const n of graph.nodes) {
    const out = graph.edges.filter(e => e.source === n.id);
    const branches = out.map(e => e.branch).sort().join(",");
    const expected = n.type === "end" ? "" : n.type === "clicked" || n.type === "opened" ? "no,yes" : "next";
    if (branches !== expected) errors.push(`${n.label || n.id} : liaisons incomplètes ou dupliquées.`);
    if (n.type === "email" && !z.string().uuid().safeParse(n.emailId || n.campaignId).success) errors.push(`${n.label}: choisissez un email.`);
    if ((n.type === "delay" || n.type === "clicked" || n.type === "opened") && n.delayHours <= 0) errors.push(`${n.label}: délai strictement positif requis.`);
    if ((n.type === "clicked" || n.type === "opened") && byId.get(n.referenceNodeId)?.type !== "email") errors.push(`${n.label}: choisissez l’email à observer.`);
  }
  const visited = new Set<string>(), visiting = new Set<string>();
  function walk(id: string, emails: Set<string>) {
    if (visiting.has(id)) { errors.push("Les boucles ne sont pas autorisées."); return; }
    const node = byId.get(id); if (!node) return;
    visiting.add(id); visited.add(id);
    if ((node.type === "clicked" || node.type === "opened") && !emails.has(node.referenceNodeId)) errors.push(`${node.label}: l’email observé doit précéder cette condition sur chaque branche.`);
    const next = new Set(emails); if (node.type === "email") next.add(id);
    // Each path is checked, including merged branches; depth is bounded by node count.
    for (const e of graph.edges.filter(e => e.source === id)) walk(e.target, next);
    visiting.delete(id);
  }
  if (starts[0]) walk(starts[0].id, new Set());
  if (visited.size !== graph.nodes.length) errors.push("Tous les nœuds doivent être reliés au départ.");
  return [...new Set(errors)];
}
export function nextNode(graph: Graph, id: string, branch: "next" | "yes" | "no" = "next") { return graph.edges.find(e => e.source === id && e.branch === branch)?.target ?? null; }
export function conditionBranch(clicked: boolean, now: number, deadline: number): "yes" | "no" | null { return clicked ? "yes" : now >= deadline ? "no" : null; }
export function validateFutureDate(value: string, now = Date.now()): string { const time = Date.parse(value); if (!Number.isFinite(time) || time <= now) throw new Error("Choisissez une date future."); return new Date(time).toISOString(); }
export const FLOW_STATUS: Record<string, string> = { draft: "Brouillon", active: "Actif", paused: "En pause", archived: "Archivé", pending: "Planifié", processing: "En cours", sent: "Envoyé", failed: "Erreur", cancelled: "Annulé", running: "En cours", waiting_delay: "Attente", waiting_condition: "Observation", completed: "Terminé" };