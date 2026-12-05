import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, Download, Eraser, Loader2, Sparkles, Undo2, Wand2, X } from "lucide-react";
import { toast } from "sonner";
import { editDesignImage, saveRetouch } from "@/yxel/lib/design-ai.functions";
import { aiEditSize, RETOUCH_MODELS, type RetouchModelId } from "@/yxel/lib/retouch";
import { Button } from "@/components/ui/button";

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Image illisible."));
    img.src = src;
  });
}

function makeCanvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("Canvas indisponible.");
  return { c, ctx };
}

export function RetouchStudioDialog({
  open,
  imageUrl,
  width,
  height,
  onClose,
  onApply,
}: {
  open: boolean;
  imageUrl: string | null;
  width: number;
  height: number;
  onClose: () => void;
  onApply: (src: string) => void;
}) {
  const [brushSize, setBrushSize] = useState(32);
  const [prompt, setPrompt] = useState("");
  const [model, setModel] = useState<RetouchModelId>("pro");
  // Every step stays in memory (data URLs at the design's exact size); nothing is stored until validation.
  const [history, setHistory] = useState<string[]>([]);
  const [hasStroke, setHasStroke] = useState(false);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);

  const maskCanvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);

  const current = history[history.length - 1] ?? imageUrl;
  const steps = history.length - 1;

  const clearMask = () => {
    const c = maskCanvasRef.current;
    c?.getContext("2d")?.clearRect(0, 0, c.width, c.height);
    setHasStroke(false);
  };

  useEffect(() => {
    if (!open) return;
    setHistory(imageUrl ? [imageUrl] : []);
    setPrompt("");
    clearMask();
  }, [open, imageUrl]);

  const editFn = useServerFn(editDesignImage);
  const saveFn = useServerFn(saveRetouch);

  const retouch = useMutation({
    mutationFn: async () => {
      const strokes = maskCanvasRef.current;
      if (!current || !strokes) throw new Error("Image introuvable.");
      const ai = aiEditSize(width, height);
      const base = await loadImage(current);

      // Image and strict binary mask, resized together to the model size (same ratio as the design).
      const img = makeCanvas(ai.w, ai.h);
      img.ctx.drawImage(base, 0, 0, ai.w, ai.h);
      const mask = makeCanvas(ai.w, ai.h);
      mask.ctx.fillStyle = "#000000";
      mask.ctx.fillRect(0, 0, ai.w, ai.h);
      mask.ctx.globalCompositeOperation = "destination-out";
      mask.ctx.drawImage(strokes, 0, 0, ai.w, ai.h);

      const res = await editFn({
        data: { prompt: prompt.trim(), imageBase64: img.c.toDataURL("image/png"), maskBase64: mask.c.toDataURL("image/png"), width: ai.w, height: ai.h, model },
      });
      if (!res.ok) throw new Error(res.message);
      const edited = await loadImage(res.src);

      // Pixel-lock: keep the original everywhere, paste the AI result only inside the painted area (soft edges).
      const feather = Math.max(2, Math.round(brushSize / 6));
      const soft = makeCanvas(width, height);
      soft.ctx.filter = `blur(${feather}px)`;
      soft.ctx.drawImage(strokes, 0, 0, width, height);
      const patch = makeCanvas(width, height);
      patch.ctx.drawImage(edited, 0, 0, width, height);
      patch.ctx.globalCompositeOperation = "destination-in";
      patch.ctx.drawImage(soft.c, 0, 0);
      const out = makeCanvas(width, height);
      out.ctx.drawImage(base, 0, 0, width, height);
      out.ctx.drawImage(patch.c, 0, 0);
      return out.c.toDataURL("image/png");
    },
    onSuccess: (src) => {
      setHistory((h) => [...h, src]);
      clearMask();
      setPrompt("");
      toast.success("Retouche appliquée. Vous pouvez continuer ou valider.");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "La retouche IA a échoué."),
  });

  const save = useMutation({
    mutationFn: async () => {
      if (!current) throw new Error("Image introuvable.");
      const res = await saveFn({ data: { imageBase64: current } });
      if (!res.ok) throw new Error(res.message);
      return res.src;
    },
    onSuccess: (src) => {
      onApply(src);
      onClose();
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "L’enregistrement a échoué."),
  });

  if (!open || !current) return null;
  const busy = retouch.isPending || save.isPending;

  const paintAt = (e: RPointerEvent<HTMLCanvasElement>) => {
    const c = maskCanvasRef.current;
    if (!c) return;
    const r = c.getBoundingClientRect();
    const scaleX = c.width / r.width;
    const scaleY = c.height / r.height;
    const x = (e.clientX - r.left) * scaleX;
    const y = (e.clientY - r.top) * scaleY;
    setCursor({ x: e.clientX - r.left, y: e.clientY - r.top });
    if (!drawing.current || busy) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const from = last.current ?? { x, y };
    ctx.strokeStyle = "rgb(255, 45, 149)";
    ctx.lineWidth = brushSize * scaleX;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(x, y);
    ctx.stroke();
    last.current = { x, y };
    if (!hasStroke) setHasStroke(true);
  };

  const canRun = !!prompt.trim() && hasStroke && !busy;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background/95 backdrop-blur-md">
      <div className="flex items-center justify-between border-b bg-card px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <Wand2 className="size-4 shrink-0 text-accent" />
          <h2 className="text-sm font-semibold">Studio Retouche IA</h2>
          <span className="hidden truncate text-xs text-muted-foreground sm:inline">
            {steps > 0 ? `${steps} retouche${steps > 1 ? "s" : ""} — continuez ou validez` : "Peignez la zone à modifier puis décrivez la retouche"}
          </span>
        </div>
        <button type="button" aria-label="Fermer le studio" onClick={onClose} disabled={save.isPending} className="rounded-lg p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground">
          <X className="size-4" />
        </button>
      </div>

      <div className="relative flex flex-1 items-center justify-center overflow-hidden p-4">
        <div className="relative max-h-full max-w-full overflow-hidden rounded-xl border bg-card shadow-artboard">
          <img src={current} alt="Aperçu du design" className="block max-h-[65vh] max-w-[90vw] object-contain select-none" draggable={false} />
          <canvas
            ref={maskCanvasRef}
            width={width}
            height={height}
            onPointerDown={(e) => { drawing.current = true; last.current = null; e.currentTarget.setPointerCapture(e.pointerId); paintAt(e); }}
            onPointerMove={paintAt}
            onPointerUp={() => { drawing.current = false; last.current = null; }}
            onPointerLeave={() => { drawing.current = false; last.current = null; setCursor(null); }}
            className="absolute inset-0 size-full cursor-none touch-none opacity-45"
          />
          {cursor && !busy && (
            <div
              className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-accent bg-accent/20"
              style={{ left: cursor.x, top: cursor.y, width: brushSize, height: brushSize }}
            />
          )}
          {busy && (
            <div className="absolute inset-0 grid place-items-center bg-card/60 backdrop-blur-[2px]">
              <div className="flex items-center gap-2 rounded-full bg-card px-4 py-2 text-sm shadow-island">
                <Loader2 className="size-4 animate-spin text-accent" /> {save.isPending ? "Enregistrement…" : "Retouche IA en cours…"}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="space-y-3 border-t bg-card px-4 py-3">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            Pinceau {brushSize}px
            <input type="range" min={10} max={80} value={brushSize} onChange={(e) => setBrushSize(Number(e.target.value))} className="w-24 accent-accent" />
          </label>
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            Modèle
            <select
              aria-label="Modèle IA de retouche"
              value={model}
              onChange={(e) => setModel(e.target.value as RetouchModelId)}
              disabled={busy}
              className="h-9 rounded-xl border bg-background px-2 text-sm text-foreground outline-hidden focus:border-accent"
            >
              {RETOUCH_MODELS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            </select>
          </label>
          <Button type="button" variant="outline" size="sm" onClick={clearMask} disabled={!hasStroke || busy}>
            <Eraser className="mr-1.5 size-3.5" /> Effacer le masque
          </Button>
          <input
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && canRun) retouch.mutate(); }}
            placeholder="Ex : ajoute un tableau d'art moderne, supprime cet objet…"
            className="h-9 min-w-[200px] flex-1 rounded-xl border bg-background px-3 text-sm outline-hidden focus:border-accent"
          />
          <Button type="button" size="sm" disabled={!canRun} onClick={() => retouch.mutate()}>
            <Sparkles className="mr-1.5 size-3.5" /> Lancer la retouche
          </Button>
        </div>
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2">
          <Button type="button" variant="outline" size="sm" disabled={steps < 1 || busy} onClick={() => { setHistory((h) => h.slice(0, -1)); clearMask(); }}>
            <Undo2 className="mr-1.5 size-3.5" /> Annuler la dernière retouche
          </Button>
          <div className="flex items-center gap-2">
            <a href={current} download="design-retouche.png" className="inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-sm font-medium hover:bg-secondary">
              <Download className="size-4" /> Télécharger
            </a>
            <Button type="button" size="sm" disabled={steps < 1 || busy} onClick={() => save.mutate()}>
              <Check className="mr-1.5 size-4" /> Valider et créer la nouvelle page
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
