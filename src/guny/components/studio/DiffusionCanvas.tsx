import { useRef } from "react";
import { Button } from "@/guny/components/ui/button";
import { Mail, Clock, GitBranch, Flag, Play } from "lucide-react";
import { NODE_LABELS, type Graph, type FlowNode } from "@/guny/lib/diffusion";
const ICONS = { start: Play, email: Mail, delay: Clock, clicked: GitBranch, opened: GitBranch, end: Flag };
export function DiffusionCanvas({ graph, selected, onSelect, onMove, disabled }: { graph: Graph; selected: string | null; onSelect: (id: string) => void; onMove: (id: string, x: number, y: number) => void; disabled: boolean }) {
  const drag = useRef<{ id: string; dx: number; dy: number } | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const width = Math.max(850, ...graph.nodes.map(n => n.x + 270)), height = Math.max(600, ...graph.nodes.map(n => n.y + 190));
  function begin(event: React.PointerEvent, node: FlowNode) {
    onSelect(node.id);
    const rect = svgRef.current?.getBoundingClientRect(); if (!rect || disabled) return;
    drag.current = { id: node.id, dx: event.clientX - rect.left - node.x, dy: event.clientY - rect.top - node.y };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  return <div className="h-[560px] overflow-auto border bg-canvas" aria-label="Schéma de diffusion">
    <svg ref={svgRef} width={width} height={height} role="group" aria-label="Nœuds et liaisons du scénario" onPointerMove={event => {
      const d = drag.current, rect = svgRef.current?.getBoundingClientRect(); if (!d || !rect) return;
      onMove(d.id, Math.min(4000, Math.max(0, event.clientX - rect.left - d.dx)), Math.min(10000, Math.max(0, event.clientY - rect.top - d.dy)));
    }} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
      <defs><marker id="flow-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" className="fill-muted-foreground" /></marker></defs>
      {graph.edges.map(edge => {
        const a = graph.nodes.find(n => n.id === edge.source), b = graph.nodes.find(n => n.id === edge.target); if (!a || !b) return null;
        const x1 = a.x + 115, y1 = a.y + 130, x2 = b.x + 115, y2 = b.y, mid = (y1 + y2) / 2;
        return <g key={edge.id}><path d={`M${x1},${y1} C${x1},${mid} ${x2},${mid} ${x2},${y2}`} fill="none" className={edge.branch === "yes" ? "stroke-primary" : "stroke-muted-foreground"} strokeWidth="2" markerEnd="url(#flow-arrow)" />{edge.branch !== "next" && <text x={(x1 + x2) / 2 + 8} y={mid - 6} className="fill-foreground text-xs">{edge.branch === "yes" ? "Oui" : "Non"}</text>}</g>;
      })}
      {graph.nodes.map(node => {
        const Icon = ICONS[node.type];
        return <foreignObject key={node.id} x={node.x} y={node.y} width="230" height="130"><Button type="button" variant="outline" aria-pressed={selected === node.id} aria-label={`${NODE_LABELS[node.type]} : ${node.label}`} onClick={() => onSelect(node.id)} onPointerDown={event => begin(event, node)} className={`h-full w-full touch-none flex-col items-start justify-start gap-2 overflow-hidden whitespace-normal rounded-md bg-card p-4 text-left ${selected === node.id ? "border-primary ring-2 ring-ring" : ""}`}><span className="flex items-center gap-2 text-xs text-muted-foreground"><Icon className="size-4 shrink-0" />{NODE_LABELS[node.type]}</span><span className="line-clamp-2 break-words text-sm font-medium">{node.label || NODE_LABELS[node.type]}</span>{["delay", "clicked", "opened"].includes(node.type) && <span className="text-xs text-muted-foreground">{node.delayHours} h</span>}</Button></foreignObject>;
      })}
    </svg>
  </div>;
}