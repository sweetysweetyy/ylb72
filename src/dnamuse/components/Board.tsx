import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Maximize2, Minus, Plus } from "lucide-react";

export type Pos = { x: number; y: number };
export type BoardItem = { id: string; width: number; render: (dragHandle: (e: React.PointerEvent) => void) => ReactNode };

type View = { x: number; y: number; k: number };

export function Board({
  items, layout, onMove, fitKey,
}: {
  items: BoardItem[];
  layout: Record<string, Pos>;
  onMove: (id: string, pos: Pos) => void;
  fitKey: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ x: 40, y: 40, k: 0.8 });
  const [local, setLocal] = useState<Record<string, Pos>>(layout);
  const [top, setTop] = useState<string | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; k: number } | null>(null);

  useEffect(() => setLocal(layout), [layout]);

  const fit = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const xs = items.map((i) => (layout[i.id]?.x ?? 0));
    const ys = items.map((i) => (layout[i.id]?.y ?? 0));
    const xe = items.map((i) => (layout[i.id]?.x ?? 0) + i.width);
    if (!xs.length) return;
    const minX = Math.min(...xs), minY = Math.min(...ys), maxX = Math.max(...xe), maxY = Math.max(...ys) + 520;
    const w = el.clientWidth, h = el.clientHeight;
    const k = Math.min(1, Math.max(0.25, Math.min((w - 80) / (maxX - minX), (h - 200) / (maxY - minY))));
    setView({ k, x: (w - (maxX - minX) * k) / 2 - minX * k, y: 90 - minY * k });
  }, [items, layout]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setTimeout(fit, 50); return () => clearTimeout(t); }, [fitKey]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement).closest("[data-scroll]")) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) {
        const mx = e.clientX - r.left, my = e.clientY - r.top;
        setView((v) => {
          const k = Math.min(2, Math.max(0.2, v.k * Math.exp(-e.deltaY * 0.01)));
          return { k, x: mx - ((mx - v.x) * k) / v.k, y: my - ((my - v.y) * k) / v.k };
        });
      } else {
        setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const zoomBy = (f: number) => {
    const el = ref.current!;
    const mx = el.clientWidth / 2, my = el.clientHeight / 2;
    setView((v) => {
      const k = Math.min(2, Math.max(0.2, v.k * f));
      return { k, x: mx - ((mx - v.x) * k) / v.k, y: my - ((my - v.y) * k) / v.k };
    });
  };

  const onBgDown = (e: React.PointerEvent) => {
    if (e.target !== e.currentTarget && !(e.target as HTMLElement).dataset["bg"]) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()] as { x: number; y: number }[];
      if (a && b) pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), k: view.k };
    }
  };
  const onBgMove = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()] as { x: number; y: number }[];
      if (!a || !b) return;
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const r = ref.current!.getBoundingClientRect();
      const mx = (a.x + b.x) / 2 - r.left, my = (a.y + b.y) / 2 - r.top;
      const k = Math.min(2, Math.max(0.2, (pinch.current.k * d) / pinch.current.d));
      setView((v) => ({ k, x: mx - ((mx - v.x) * k) / v.k, y: my - ((my - v.y) * k) / v.k }));
    } else {
      setView((v) => ({ ...v, x: v.x + e.clientX - prev.x, y: v.y + e.clientY - prev.y }));
    }
  };
  const onBgUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  };

  const startDrag = (id: string) => (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("button")) return;
    e.preventDefault();
    e.stopPropagation();
    setTop(id);
    const start = { x: e.clientX, y: e.clientY };
    const origin = local[id] ?? { x: 0, y: 0 };
    let last = origin;
    const move = (ev: PointerEvent) => {
      last = { x: Math.round(origin.x + (ev.clientX - start.x) / view.k), y: Math.round(origin.y + (ev.clientY - start.y) / view.k) };
      setLocal((l) => ({ ...l, [id]: last }));
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      onMove(id, last);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  return (
    <div
      ref={ref}
      data-bg="1"
      className="dna-board-grid absolute inset-0 touch-none overflow-hidden select-none"
      style={{ backgroundSize: `${24 * view.k}px ${24 * view.k}px`, backgroundPosition: `${view.x}px ${view.y}px` }}
      onPointerDown={onBgDown}
      onPointerMove={onBgMove}
      onPointerUp={onBgUp}
      onPointerCancel={onBgUp}
    >
      <div className="absolute top-0 left-0 origin-top-left" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}>
        {items.map((it) => {
          const p = local[it.id] ?? { x: 0, y: 0 };
          return (
            <div key={it.id} className="absolute" style={{ left: p.x, top: p.y, width: it.width, zIndex: top === it.id ? 20 : 1 }}
              onPointerDown={() => setTop(it.id)}>
              {it.render(startDrag(it.id))}
            </div>
          );
        })}
      </div>
      <div className="dna-glass absolute right-4 bottom-4 flex items-center gap-1 rounded-full p-1 text-xs max-md:bottom-auto max-md:top-20">
        <button onClick={() => zoomBy(0.85)} className="rounded-full p-2 hover:bg-accent" aria-label="Dézoomer"><Minus className="size-3.5" /></button>
        <span className="w-10 text-center font-mono tabular-nums">{Math.round(view.k * 100)}%</span>
        <button onClick={() => zoomBy(1.15)} className="rounded-full p-2 hover:bg-accent" aria-label="Zoomer"><Plus className="size-3.5" /></button>
        <button onClick={fit} className="rounded-full p-2 hover:bg-accent" aria-label="Recentrer"><Maximize2 className="size-3.5" /></button>
      </div>
    </div>
  );
}