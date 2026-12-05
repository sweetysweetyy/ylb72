import { yx } from "@/yxel/lib/db";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  ArrowDown, ArrowLeft, ArrowUp, ArrowUpRight, Check, Circle, Download, Loader2, Pencil, Minus, MousePointer2,
  Layers, ImagePlus, LayoutGrid, PanelRightClose, PanelRightOpen, Plus, Redo2, RotateCw, ScanLine, Sparkles, Square, Trash2, Type, Undo2, Wand2, X, Palette, Scale, Copy, ShoppingBag, FileSpreadsheet, ChevronLeft, ChevronRight, CopyPlus, FileArchive,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { generateDesign, generateDesignImage } from "@/yxel/lib/design-ai.functions";
import { canEditElement, hitTestElement, mergeAIElements, elementsInRegion, FONTS, flushPages, goToPage, insertPageAfter, removeActivePage, moveActivePage, type DesignDoc, type DesignElement, type Region } from "@/yxel/lib/design-types";
import { ArtboardThumb, captureZip } from "./ArtboardThumb";
import type { DesignRow } from "@/yxel/lib/designs";
import { AI_MODELS, DEFAULT_AI_MODEL, type AIModelId } from "@/yxel/lib/ai-models";
import { DesignCanvas } from "./DesignCanvas";
import { LayersPanel } from "./LayersPanel";
import { ImageAIDialog } from "./ImageAIDialog";
import { CommunityAssetsPanel } from "./CommunityAssetsPanel";
import { RetouchStudioDialog } from "./RetouchStudioDialog";
import { BrandKitDialog } from "./BrandKitDialog";
import { ContrastBadge, CopywritingPopover } from "./CopywritingPopover";
import { MultiFormatDialog } from "./MultiFormatDialog";
import { ProductStudioDialog } from "./ProductStudioDialog";
import { BulkCsvDialog } from "./BulkCsvDialog";
import { rebalance } from "@/yxel/lib/rebalance";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

type Tool = "select" | "mask";
type ResizeHandle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";
type Interaction =
  | { kind: "move"; id: string; sx: number; sy: number; ox: number; oy: number; moved: boolean }
  | { kind: "resize"; id: string; handle: ResizeHandle; sx: number; sy: number; ox: number; oy: number; ow: number; oh: number; ofs: number | undefined }
  | { kind: "rotate"; id: string; cx: number; cy: number; startAngle: number; origRotation: number }
  | { kind: "mask"; sx: number; sy: number };

const RESIZE_HANDLES: Array<{ id: ResizeHandle; cursor: string; left?: string; right?: string; top?: string; bottom?: string }> = [
  { id: "nw", cursor: "cursor-nwse-resize", left: "0%", top: "0%" },
  { id: "n", cursor: "cursor-ns-resize", left: "50%", top: "0%" },
  { id: "ne", cursor: "cursor-nesw-resize", left: "100%", top: "0%" },
  { id: "e", cursor: "cursor-ew-resize", left: "100%", top: "50%" },
  { id: "se", cursor: "cursor-nwse-resize", left: "100%", top: "100%" },
  { id: "s", cursor: "cursor-ns-resize", left: "50%", top: "100%" },
  { id: "sw", cursor: "cursor-nesw-resize", left: "0%", top: "100%" },
  { id: "w", cursor: "cursor-ew-resize", left: "0%", top: "50%" },
];

const SUGGESTIONS = [
  "Affiche minimaliste pour un concert de jazz, tons bleu nuit et or",
  "Post Instagram promo -30% pour une boutique de sneakers, énergique",
  "Carte d'invitation élégante pour un mariage, beige et vert sauge",
];

let idCounter = 0;
const newId = () => `el-${Date.now().toString(36)}-${(idCounter++).toString(36)}`;

export function Editor({ design }: { design: DesignRow }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(design.name);
  const [doc, setDoc] = useState<DesignDoc>({
    width: design.width,
    height: design.height,
    background: design.pages[0]?.background ?? design.background,
    elements: design.pages[0]?.elements ?? design.elements,
    pages: design.pages,
    activePage: 0,
  });
  const [past, setPast] = useState<DesignDoc[]>([]);
  const [future, setFuture] = useState<DesignDoc[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool>("select");
  const [region, setRegion] = useState<Region | null>(null);
  const [draftRegion, setDraftRegion] = useState<Region | null>(null);
  const [islandOpen, setIslandOpen] = useState(true);
  const [layersOpen, setLayersOpen] = useState(true);
  const [elementsOpen, setElementsOpen] = useState(false);
  const [retouchOpen, setRetouchOpen] = useState(false);
  const [retouchImage, setRetouchImage] = useState<string | null>(null);
  const [retouchSize, setRetouchSize] = useState({ w: 0, h: 0 });
  const [zipping, setZipping] = useState(false);
  const zipRefs = useRef<Array<HTMLDivElement | null>>([]);
  const [imageOpen, setImageOpen] = useState(false);
  const [dialog, setDialog] = useState<"brand" | "formats" | "product" | "bulk" | null>(null);
  const [imagePrompt, setImagePrompt] = useState("");
  const [imageError, setImageError] = useState<string | null>(null);
  const [prompt, setPrompt] = useState("");
  const [model, setModel] = useState<AIModelId>(DEFAULT_AI_MODEL);
  const [reply, setReply] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "error">("saved");
  const [fit, setFit] = useState(0.5);
  const [zoom, setZoom] = useState(1);

  const viewportRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const interaction = useRef<Interaction | null>(null);
  const docRef = useRef(doc);
  docRef.current = doc;

  const scale = fit * zoom;

  // Fit artboard to the available space, leaving room for the bars.
  useLayoutEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const compute = () => {
      const r = el.getBoundingClientRect();
      const reserved = r.width >= 768 && layersOpen ? 360 : r.width < 640 ? 32 : 160;
      const availW = Math.max(100, r.width - reserved);
      const availH = Math.max(100, r.height - 300);
      setFit(Math.min(availW / doc.width, availH / doc.height));
    };
    compute();
    const ro = new ResizeObserver(compute);
    ro.observe(el);
    return () => ro.disconnect();
  }, [doc.width, doc.height, layersOpen]);

  useEffect(() => { if (window.innerWidth < 768) setLayersOpen(false); }, []);

  // Autosave
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setSaveState("saving");
    const t = setTimeout(async () => {
      const { error } = await yx(supabase)
        .from("yx_designs")
        .update((() => {
          const pages = flushPages(doc);
          const first = pages[0]!;
          // Page 1 also goes to the legacy columns so older readers (dashboard thumbnails) keep working.
          return { name: name.trim() || "Sans titre", background: first.background, elements: JSON.parse(JSON.stringify(first.elements)), pages: JSON.parse(JSON.stringify(pages)) };
        })())
        .eq("id", design.id);
      setSaveState(error ? "error" : "saved");
      if (!error) queryClient.invalidateQueries({ queryKey: ["yx_designs"], exact: true });
    }, 700);
    return () => clearTimeout(t);
  }, [doc, name, design.id, queryClient]);

  const commit = useCallback((next: DesignDoc | ((d: DesignDoc) => DesignDoc)) => {
    setPast((p) => [...p.slice(-60), docRef.current]);
    setFuture([]);
    setDoc((d) => (typeof next === "function" ? next(d) : next));
  }, []);

  const undo = useCallback(() => {
    setPast((p) => {
      const prev = p[p.length - 1];
      if (!prev) return p;
      setFuture((f) => [docRef.current, ...f]);
      setDoc(prev);
      return p.slice(0, -1);
    });
  }, []);
  const redo = useCallback(() => {
    setFuture((f) => {
      const next = f[0];
      if (!next) return f;
      setPast((p) => [...p, docRef.current]);
      setDoc(next);
      return f.slice(1);
    });
  }, []);

  const updateEl = useCallback((id: string, patch: Partial<DesignElement>, record = true) => {
    const fn = (d: DesignDoc) => ({ ...d, elements: d.elements.map((e) => {
      if (e.id !== id) return e;
      if (!canEditElement(e) && patch.locked === undefined && patch.hidden === undefined && patch.name === undefined) return e;
      return { ...e, ...patch };
    }) });
    if (record) commit(fn);
    else setDoc(fn);
  }, [commit]);

  const removeSelected = useCallback(() => {
    if (!selectedId || !docRef.current.elements.some((e) => e.id === selectedId && canEditElement(e))) return;
    commit((d) => ({ ...d, elements: d.elements.filter((e) => e.id !== selectedId) }));
    setSelectedId(null);
  }, [selectedId, commit]);

  const selected = doc.elements.find((e) => e.id === selectedId) ?? null;
  const maskedIds = useMemo(() => (region ? elementsInRegion(doc.elements, region).map((e) => e.id) : []), [region, doc.elements]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "z") {
        if (typing) return;
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (typing) return;
      if (e.key === "Delete" || e.key === "Backspace") removeSelected();
      else if (e.key === "Escape") { setRegion(null); setSelectedId(null); setTool("select"); }
      else if (e.key === "v") setTool("select");
      else if (e.key === "m") setTool("mask");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo, removeSelected]);

  const toDesign = (clientX: number, clientY: number) => {
    const r = stageRef.current?.getBoundingClientRect();
    if (!r) return { x: 0, y: 0 };
    return { x: (clientX - r.left) / scale, y: (clientY - r.top) / scale };
  };

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const it = interaction.current;
      if (!it) return;
      const p = toDesign(e.clientX, e.clientY);
      if (it.kind === "move") {
        const dx = p.x - it.sx, dy = p.y - it.sy;
        if (!it.moved && Math.hypot(dx, dy) * scale < 3) return;
        if (!it.moved) { it.moved = true; setPast((pp) => [...pp.slice(-60), docRef.current]); setFuture([]); }
        updateEl(it.id, { x: Math.round(it.ox + dx), y: Math.round(it.oy + dy) }, false);
      } else if (it.kind === "resize") {
        const dx = p.x - it.sx;
        const dy = p.y - it.sy;
        let x = it.ox, y = it.oy, w = it.ow, h = it.oh;
        if (it.handle.includes("e")) w = Math.max(8, it.ow + dx);
        if (it.handle.includes("s")) h = Math.max(8, it.oh + dy);
        if (it.handle.includes("w")) {
          w = Math.max(8, it.ow - dx);
          x = it.ox + (it.ow - w);
        }
        if (it.handle.includes("n")) {
          h = Math.max(8, it.oh - dy);
          y = it.oy + (it.oh - h);
        }
        if (e.shiftKey && it.ow > 0 && it.oh > 0) {
          const ratio = it.ow / it.oh;
          if (it.handle === "n" || it.handle === "s") w = Math.max(8, h * ratio);
          else if (it.handle === "e" || it.handle === "w") h = Math.max(8, w / ratio);
          else {
            h = Math.max(8, w / ratio);
            if (it.handle.includes("n")) y = it.oy + (it.oh - h);
          }
        }
        const patch: Partial<DesignElement> = { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
        if (it.ofs !== undefined && e.shiftKey) patch.fontSize = Math.max(4, Math.round((it.ofs * w) / it.ow));
        updateEl(it.id, patch, false);
      } else if (it.kind === "rotate") {
        const angle = Math.atan2(p.y - it.cy, p.x - it.cx) * (180 / Math.PI);
        let nextRot = Math.round(it.origRotation + (angle - it.startAngle));
        if (e.shiftKey) nextRot = Math.round(nextRot / 15) * 15;
        updateEl(it.id, { rotation: ((nextRot % 360) + 360) % 360 }, false);
      } else {
        setDraftRegion({ x: Math.min(it.sx, p.x), y: Math.min(it.sy, p.y), w: Math.abs(p.x - it.sx), h: Math.abs(p.y - it.sy) });
      }
    };
    const up = () => {
      const it = interaction.current;
      interaction.current = null;
      if (it?.kind === "mask") {
        setDraftRegion((dr) => {
          if (dr && dr.w * scale > 6 && dr.h * scale > 6) {
            setRegion(dr);
            setTimeout(() => textareaRef.current?.focus(), 0);
          }
          return null;
        });
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scale, updateEl]);

  function onStageDown(e: RPointerEvent) {
    if (ai.isPending) return;
    const p = toDesign(e.clientX, e.clientY);
    if (tool === "mask") {
      e.preventDefault();
      setRegion(null);
      interaction.current = { kind: "mask", sx: p.x, sy: p.y };
      setDraftRegion({ x: p.x, y: p.y, w: 0, h: 0 });
      return;
    }
    // hit test topmost element
    const hit = hitTestElement(doc.elements, p.x, p.y);
    if (hit) {
      setSelectedId(hit.id);
      interaction.current = { kind: "move", id: hit.id, sx: p.x, sy: p.y, ox: hit.x, oy: hit.y, moved: false };
    } else setSelectedId(null);
  }

  function addElement(type: DesignElement["type"]) {
    const w = Math.round(doc.width * (type === "text" ? 0.6 : 0.3));
    const h = type === "text" ? Math.round(doc.width * 0.09) : w;
    const el: DesignElement = {
      id: newId(), type, w, h,
      x: Math.round((doc.width - w) / 2), y: Math.round((doc.height - h) / 2),
      ...(type === "text"
        ? { text: "Votre texte", fontSize: Math.round(doc.width * 0.06), fontFamily: "Inter Tight", fontWeight: 700, color: "#111111", align: "center" as const }
        : { fill: type === "rect" ? "#7c5cff" : "#ff7a59", ...(type === "rect" ? { radius: Math.round(w * 0.06) } : {}) }),
    };
    commit((d) => ({ ...d, elements: [...d.elements, el] }));
    setSelectedId(el.id);
    setTool("select");
  }

  function reorder(dir: 1 | -1, id = selectedId) {
    if (!id || !docRef.current.elements.some((e) => e.id === id && canEditElement(e))) return;
    commit((d) => {
      const i = d.elements.findIndex((e) => e.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= d.elements.length) return d;
      const els = [...d.elements];
      const a = els[i], b = els[j];
      if (!a || !b) return d;
      els[i] = b; els[j] = a;
      return { ...d, elements: els };
    });
  }

  const gen = useServerFn(generateDesign);
  const ai = useMutation({
    mutationFn: (text: string) => {
      const targetId = !region && selected && canEditElement(selected) ? selected.id : undefined;
      return gen({
        data: {
          prompt: text,
          doc: { width: doc.width, height: doc.height, background: doc.background, elements: doc.elements },
          model,
          ...(region ? { region, regionIds: maskedIds } : {}),
          ...(targetId ? { targetElementId: targetId } : {}),
        },
      });
    },
    onSuccess: (res) => {
      if (!res.ok || !res.elements) {
        toast.error(res.message);
        return;
      }
      const els = res.elements;
      const targetId = !region && selected && canEditElement(selected) ? selected.id : undefined;
      const restrictedIds = targetId ? [targetId] : region ? maskedIds : undefined;
      commit((d) => ({ ...d, elements: mergeAIElements(d.elements, els, restrictedIds), background: region || targetId ? d.background : res.background ?? d.background }));
      setReply(res.message);
      setPrompt("");
      setRegion(null);
      if (!targetId) setSelectedId(null);
      setTool("select");
    },
    onError: () => toast.error("La génération a échoué. Réessayez."),
  });

  const imageGen = useServerFn(generateDesignImage);
  const imageAI = useMutation({
    mutationFn: (text: string) => imageGen({ data: { prompt: text } }),
    onMutate: () => setImageError(null),
    onSuccess: (res) => {
      if (!res.ok) { setImageError(res.message); return; }
      const current = docRef.current;
      const side = Math.round(Math.min(current.width, current.height) * 0.5);
      const element: DesignElement = { id: newId(), name: imagePrompt.trim().slice(0, 50), type: "image", src: res.src, fit: "contain", w: side, h: side, x: Math.round((current.width - side) / 2), y: Math.round((current.height - side) / 2) };
      commit((d) => ({ ...d, elements: [...d.elements, element] }));
      setSelectedId(element.id);
      setTool("select");
      setImageOpen(false);
      setImagePrompt("");
      toast.success("Image ajoutée.");
    },
    onError: () => setImageError("La génération a échoué. Votre description est conservée."),
  });

  const initialGeneration = useRef(false);
  useEffect(() => {
    if (initialGeneration.current) return;
    initialGeneration.current = true;
    const key = `design-prompt:${design.id}`;
    const initial = sessionStorage.getItem(key);
    if (!initial) return;
    sessionStorage.removeItem(key); // Consume before inference: refresh never replays a billed request.
    setPrompt(initial);
    ai.mutate(initial);
  }, [design.id, ai.mutate]);

  function send() {
    const text = prompt.trim();
    if (!text || ai.isPending || imageAI.isPending) return;
    ai.mutate(text);
  }

  async function exportPng() {
    if (!canvasRef.current) return;
    const prevSel = selectedId;
    setSelectedId(null);
    try {
      const { toPng } = await import("html-to-image");
      const url = await toPng(canvasRef.current, { pixelRatio: 1, width: doc.width, height: doc.height, cacheBust: true });
      const a = document.createElement("a");
      a.href = url;
      a.download = `${(name || "design").replace(/[^\w-]+/g, "-")}.png`;
      a.click();
    } catch {
      toast.error("L'export a échoué. Réessayez.");
    } finally {
      setSelectedId(prevSel);
    }
  }

  async function openRetouchStudio() {
    if (!canvasRef.current) return;
    const prevSel = selectedId;
    setSelectedId(null);
    try {
      // Flatten the whole active page (background, images, texts, shapes) into one image.
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const { toPng } = await import("html-to-image");
      const url = await toPng(canvasRef.current, { pixelRatio: 1, width: doc.width, height: doc.height, cacheBust: true });
      setRetouchSize({ w: doc.width, h: doc.height });
      setRetouchImage(url);
      setRetouchOpen(true);
    } catch {
      toast.error("Impossible de capturer le design pour la retouche.");
    } finally {
      setSelectedId(prevSel);
    }
  }

  function applyRetouch(src: string) {
    commit((d) => insertPageAfter(d, {
      id: newId(),
      background: "#ffffff",
      elements: [{ id: newId(), name: "Visuel retouché", type: "image", src, fit: "cover", x: 0, y: 0, w: d.width, h: d.height }],
    }));
    setSelectedId(null);
    toast.success("Nouvelle page créée avec votre visuel retouché");
  }

  const pages = flushPages(doc);
  const activePage = Math.min(doc.activePage ?? 0, pages.length - 1);
  function switchPage(i: number) {
    if (i === activePage) return;
    setDoc((d) => goToPage(d, i));
    setSelectedId(null);
    setRegion(null);
  }

  async function exportZip() {
    setZipping(true);
    try {
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const base = (name || "design").replace(/[^\w-]+/g, "-");
      await captureZip(pages.map((p, i) => ({ name: `${base}-page-${i + 1}.png`, node: zipRefs.current[i] ?? null, doc: { ...doc, background: p.background, elements: p.elements } })), `${base}.zip`);
    } catch {
      toast.error("L'export ZIP a échoué. Réessayez.");
    } finally {
      setZipping(false);
    }
  }

  function insertCommunityAsset(asset: Partial<DesignElement>, label: string) {
    const side = Math.round(Math.min(doc.width, doc.height) * 0.45);
    const el: DesignElement = {
      id: newId(),
      name: label.slice(0, 50),
      type: asset.type ?? "image",
      ...(asset.src ? { src: asset.src } : {}),
      fit: asset.fit ?? "contain",
      w: asset.w ?? side,
      h: asset.h ?? side,
      x: Math.round((doc.width - (asset.w ?? side)) / 2),
      y: Math.round((doc.height - (asset.h ?? side)) / 2),
    };
    commit((d) => ({ ...d, elements: [...d.elements, el] }));
    setSelectedId(el.id);
    setTool("select");
  }

  function magicRebalance() {
    if (!docRef.current.elements.length) return;
    commit((d) => rebalance(d));
    toast.success("Mise en page rééquilibrée. Ctrl+Z pour annuler.");
  }

  function insertProductImage(src: string) {
    const side = Math.round(Math.min(doc.width, doc.height) * 0.6);
    const el: DesignElement = { id: newId(), name: "Produit", type: "image", src, fit: "contain", w: side, h: side, x: Math.round((doc.width - side) / 2), y: Math.round((doc.height - side) / 2) };
    commit((d) => ({ ...d, elements: [...d.elements, el] }));
    setSelectedId(el.id);
    setTool("select");
  }

  function insertSticker(parts: Array<Omit<DesignElement, "id">>, label: string) {
    const k = Math.min(doc.width, doc.height) / 1080;
    const ox = Math.round(doc.width * 0.06), oy = Math.round(doc.height * 0.06);
    const els: DesignElement[] = parts.map((p) => ({
      ...p, id: newId(), name: `Sticker ${label}`,
      x: Math.round(ox + p.x * k), y: Math.round(oy + p.y * k), w: Math.round(p.w * k), h: Math.round(p.h * k),
      ...(p.fontSize ? { fontSize: Math.round(p.fontSize * k) } : {}),
      ...(p.radius ? { radius: Math.round(p.radius * k) } : {}),
    }));
    commit((d) => ({ ...d, elements: [...d.elements, ...els] }));
    setSelectedId(els[els.length - 1]?.id ?? null);
    setTool("select");
  }

  const px = (n: number) => n / scale; // screen px → design units
  const showRegion = draftRegion ?? region;

  return (
    <TooltipProvider delayDuration={300}>
      <div className="fixed inset-0 overflow-hidden bg-canvas-bg">
        {/* Top bar */}
        <header className="absolute inset-x-3 top-3 z-30 flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1 rounded-2xl border bg-card/95 p-1.5 shadow-island backdrop-blur">
            <Link to="/yxel/dashboard" aria-label="Retour à l'atelier" className="grid size-9 shrink-0 place-items-center rounded-xl text-muted-foreground hover:bg-secondary hover:text-foreground">
              <ArrowLeft className="size-4" />
            </Link>
            <div className="mx-1 h-5 w-px shrink-0 bg-border" />
            <label className="group relative flex min-w-0 items-center rounded-lg hover:bg-secondary focus-within:bg-secondary">
              <input
                aria-label="Nom du design"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-24 min-w-0 truncate bg-transparent py-1.5 pl-2 pr-7 text-sm font-medium text-foreground outline-hidden sm:w-52"
              />
              <Pencil className="pointer-events-none absolute right-2 size-3 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-0" />
            </label>
            <div className="mx-1 hidden h-5 w-px shrink-0 bg-border md:block" />
            <span className="hidden shrink-0 rounded-full bg-muted/60 px-2 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground md:inline">{doc.width} × {doc.height} px</span>
            <div className="mx-1 h-5 w-px shrink-0 bg-border" />
            <Tooltip>
              <TooltipTrigger asChild>
                <span role="status" aria-label={saveState === "saving" ? "Enregistrement…" : saveState === "saved" ? "Enregistré" : "Non enregistré"} className="mr-1 grid size-7 shrink-0 place-items-center rounded-lg">
                  {saveState === "saving" ? <Loader2 className="size-3.5 animate-spin text-muted-foreground" /> : saveState === "saved" ? <Check className="size-3.5 text-emerald-600" /> : <span className="size-2 rounded-full bg-destructive" />}
                </span>
              </TooltipTrigger>
              <TooltipContent>{saveState === "saving" ? "Enregistrement en cours…" : saveState === "saved" ? "Toutes les modifications sont enregistrées" : "Modifications non enregistrées"}</TooltipContent>
            </Tooltip>
          </div>
          <div className="flex shrink-0 items-center gap-1 rounded-2xl border bg-card/95 p-1.5 shadow-island backdrop-blur">
            <IconBtn label="Annuler (Ctrl+Z)" onClick={undo} disabled={past.length === 0}><Undo2 className="size-4" /></IconBtn>
            <IconBtn label="Rétablir (Ctrl+Maj+Z)" onClick={redo} disabled={future.length === 0}><Redo2 className="size-4" /></IconBtn>
            <div className="mx-1 hidden h-5 w-px bg-border sm:block" />
            <div className="hidden items-center sm:flex">
              <IconBtn label="Dézoomer" onClick={() => setZoom((z) => Math.max(0.25, z / 1.2))}><Minus className="size-4" /></IconBtn>
              <button type="button" onClick={() => setZoom(1)} className="w-12 text-center text-xs tabular-nums text-muted-foreground hover:text-foreground" aria-label="Ajuster à l'écran">
                {Math.round(scale * 100)}%
              </button>
              <IconBtn label="Zoomer" onClick={() => setZoom((z) => Math.min(6, z * 1.2))}><Plus className="size-4" /></IconBtn>
            </div>
            <div className="mx-1 hidden h-5 w-px bg-border sm:block" />
            <IconBtn label="Kit de marque" onClick={() => setDialog("brand")}><Palette className="size-4" /></IconBtn>
            <IconBtn label="Rééquilibrer la mise en page" onClick={magicRebalance} disabled={doc.elements.length === 0}><Scale className="size-4" /></IconBtn>
            <IconBtn label="Décliner en plusieurs formats" onClick={() => setDialog("formats")} disabled={doc.elements.length === 0}><Copy className="size-4" /></IconBtn>
            <IconBtn label="Studio Produit" onClick={() => setDialog("product")}><ShoppingBag className="size-4" /></IconBtn>
            <IconBtn label="Génération en masse (CSV)" onClick={() => setDialog("bulk")} disabled={doc.elements.length === 0}><FileSpreadsheet className="size-4" /></IconBtn>
            <button type="button" onClick={openRetouchStudio} className="ml-1 inline-flex h-9 items-center gap-1.5 rounded-xl border bg-background px-3 text-sm font-medium hover:bg-secondary">
              <Wand2 className="size-4 text-accent" /> <span className="hidden md:inline">Studio Retouche IA</span>
            </button>
            <button type="button" onClick={exportPng} className="ml-1 inline-flex h-9 items-center gap-1.5 rounded-xl bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90">
              <Download className="size-4" /> <span className="hidden sm:inline">{pages.length > 1 ? "Exporter la page" : "Exporter"}</span>
            </button>
            {pages.length > 1 && (
              <IconBtn label="Exporter toutes les pages (ZIP)" onClick={exportZip} disabled={zipping}>{zipping ? <Loader2 className="size-4 animate-spin" /> : <FileArchive className="size-4" />}</IconBtn>
            )}
          </div>
        </header>

        {/* Selection properties */}
        {selected && canEditElement(selected) && (
          <div className="absolute left-1/2 top-[68px] z-30 flex max-w-[calc(100vw-24px)] -translate-x-1/2 items-center gap-1 overflow-x-auto rounded-2xl border bg-card/95 p-1.5 shadow-island backdrop-blur">
            <label className="flex shrink-0 items-center gap-2 rounded-xl px-2 py-1 text-xs text-muted-foreground hover:bg-secondary">
              <span className="size-5 rounded-md border" style={{ background: selected.type === "text" ? selected.color : selected.fill }} />
              <input
                type="color"
                aria-label="Couleur"
                className="sr-only"
                value={toHex(selected.type === "text" ? selected.color : selected.fill)}
                onChange={(e) => updateEl(selected.id, selected.type === "text" ? { color: e.target.value } : { fill: e.target.value })}
              />
              Couleur
            </label>
            {selected.type === "text" && (
              <>
                <input
                  aria-label="Texte"
                  value={selected.text ?? ""}
                  onChange={(e) => updateEl(selected.id, { text: e.target.value }, false)}
                  className="h-8 w-40 shrink-0 rounded-lg border bg-background px-2 text-sm outline-hidden focus:border-accent"
                />
                <select
                  aria-label="Police"
                  value={selected.fontFamily ?? "Inter"}
                  onChange={(e) => updateEl(selected.id, { fontFamily: e.target.value })}
                  className="h-8 shrink-0 rounded-lg border bg-background px-1 text-sm"
                >
                  {FONTS.map((f) => <option key={f} value={f}>{f}</option>)}
                </select>
                <input
                  aria-label="Taille"
                  type="number"
                  value={selected.fontSize ?? 32}
                  onChange={(e) => updateEl(selected.id, { fontSize: Math.max(4, Number(e.target.value) || 4) }, false)}
                  className="h-8 w-16 shrink-0 rounded-lg border bg-background px-2 text-sm"
                />
                <ContrastBadge doc={doc} el={selected} />
                <CopywritingPopover doc={doc} el={selected} model={model} onApply={(text) => updateEl(selected.id, { text })} />
              </>
            )}
            <div className="mx-1 h-5 w-px shrink-0 bg-border" />
            <IconBtn label="Avancer" onClick={() => reorder(1)}><ArrowUp className="size-4" /></IconBtn>
            <IconBtn label="Reculer" onClick={() => reorder(-1)}><ArrowDown className="size-4" /></IconBtn>
            <IconBtn label="Supprimer (Suppr)" onClick={removeSelected}><Trash2 className="size-4" /></IconBtn>
          </div>
        )}

        {/* Viewport */}
        <div ref={viewportRef} className="absolute inset-0 overflow-auto">
          <div className={`flex min-h-full min-w-full flex-col items-center justify-center gap-3 px-6 pb-[150px] pt-[124px] ${layersOpen ? "md:pl-72 md:pr-20" : ""}`}>
            <div
              ref={stageRef}
              onPointerDown={onStageDown}
              className={`relative shrink-0 shadow-artboard ${tool === "mask" ? "cursor-crosshair" : "cursor-default"}`}
              style={{ width: doc.width * scale, height: doc.height * scale, touchAction: "none" }}
            >
              <div style={{ transform: `scale(${scale})`, transformOrigin: "0 0", width: doc.width, height: doc.height }}>
                <DesignCanvas ref={canvasRef} {...doc} />
                {/* Overlays */}
                <div className="pointer-events-none absolute inset-0">
                  {maskedIds.map((id) => {
                    const el = doc.elements.find((e) => e.id === id);
                    return el ? (
                      <div key={id} className="absolute bg-accent/10" style={{ left: el.x, top: el.y, width: el.w, height: el.h, outline: `${px(1)}px solid var(--accent)` }} />
                    ) : null;
                  })}
                  {selected && canEditElement(selected) && tool === "select" && (
                    <div
                      className="absolute"
                      style={{
                        left: selected.x,
                        top: selected.y,
                        width: selected.w,
                        height: selected.h,
                        outline: `${px(2)}px solid var(--accent)`,
                        outlineOffset: px(1),
                        transform: selected.rotation ? `rotate(${selected.rotation}deg)` : undefined,
                      }}
                    >
                      {/* Rotation handle 25px above top edge */}
                      <div
                        className="pointer-events-none absolute left-1/2 -translate-x-1/2 bg-accent"
                        style={{ top: -px(25), width: px(1.5), height: px(25) }}
                      />
                      <div
                        role="button"
                        aria-label="Pivoter l'élément"
                        className="pointer-events-auto absolute left-1/2 grid -translate-x-1/2 -translate-y-1/2 cursor-grab place-items-center rounded-full border-accent bg-card text-accent active:cursor-grabbing"
                        style={{ top: -px(25), width: px(20), height: px(20), borderWidth: px(2) }}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          const p = toDesign(e.clientX, e.clientY);
                          const cx = selected.x + selected.w / 2;
                          const cy = selected.y + selected.h / 2;
                          setPast((pp) => [...pp.slice(-60), docRef.current]);
                          setFuture([]);
                          interaction.current = {
                            kind: "rotate",
                            id: selected.id,
                            cx,
                            cy,
                            startAngle: Math.atan2(p.y - cy, p.x - cx) * (180 / Math.PI),
                            origRotation: selected.rotation ?? 0,
                          };
                        }}
                      >
                        <RotateCw style={{ width: px(10), height: px(10) }} />
                      </div>
                      {/* 8 directional resize handles */}
                      {RESIZE_HANDLES.map((h) => (
                        <div
                          key={h.id}
                          role="presentation"
                          className={`pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-accent bg-card ${h.cursor}`}
                          style={{ width: px(12), height: px(12), left: h.left, top: h.top, borderWidth: px(2) }}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            const p = toDesign(e.clientX, e.clientY);
                            setPast((pp) => [...pp.slice(-60), docRef.current]);
                            setFuture([]);
                            interaction.current = {
                              kind: "resize",
                              id: selected.id,
                              handle: h.id,
                              sx: p.x,
                              sy: p.y,
                              ox: selected.x,
                              oy: selected.y,
                              ow: selected.w,
                              oh: selected.h,
                              ofs: selected.type === "text" ? selected.fontSize : undefined,
                            };
                          }}
                        />
                      ))}
                    </div>
                  )}
                  {showRegion && (
                    <svg className="absolute overflow-visible" style={{ left: showRegion.x, top: showRegion.y, width: showRegion.w, height: showRegion.h }}>
                      <rect x="0" y="0" width={showRegion.w} height={showRegion.h} fill="color-mix(in oklab, var(--accent) 12%, transparent)" stroke="var(--accent)" strokeWidth={px(2)} strokeDasharray={`${px(6)} ${px(4)}`} rx={px(4)} className="mask-march" />
                    </svg>
                  )}
                </div>
              </div>
              {doc.elements.length === 0 && !ai.isPending && (
                <div className="pointer-events-none absolute inset-0 grid place-items-center p-6 text-center">
                  <p className="max-w-xs text-sm text-muted-foreground">Décrivez votre design dans la barre ci-dessous.</p>
                </div>
              )}
              {ai.isPending && (
                <div className="pointer-events-none absolute inset-0 grid place-items-center bg-card/40 backdrop-blur-[2px]">
                  <div className="flex items-center gap-2 rounded-full bg-card px-4 py-2 text-sm shadow-island">
                    <Sparkles className="size-4 animate-pulse text-accent" /> Conception en cours…
                  </div>
                </div>
              )}
            </div>
            <div className="flex max-w-full items-center gap-1 rounded-2xl border bg-card/95 p-1.5 shadow-island backdrop-blur">
              <span className="shrink-0 px-2 text-xs tabular-nums text-muted-foreground">Page {activePage + 1} / {pages.length}</span>
              <IconBtn label="Déplacer à gauche" disabled={activePage === 0} onClick={() => commit((d) => moveActivePage(d, -1))}><ChevronLeft className="size-4" /></IconBtn>
              <div className="flex min-w-0 items-center gap-1.5 overflow-x-auto px-1">
                {pages.map((p, i) => (
                  <button key={p.id} type="button" aria-label={`Page ${i + 1}`} aria-current={i === activePage} onClick={() => switchPage(i)} className={`shrink-0 rounded-lg p-0.5 ${i === activePage ? "ring-2 ring-accent" : "opacity-70 hover:opacity-100"}`}>
                    <ArtboardThumb doc={{ width: doc.width, height: doc.height, background: p.background, elements: p.elements }} box={44} />
                  </button>
                ))}
              </div>
              <IconBtn label="Déplacer à droite" disabled={activePage >= pages.length - 1} onClick={() => commit((d) => moveActivePage(d, 1))}><ChevronRight className="size-4" /></IconBtn>
              <div className="mx-0.5 h-5 w-px shrink-0 bg-border" />
              <IconBtn label="Ajouter une page" onClick={() => { commit((d) => insertPageAfter(d, { id: newId(), background: "#ffffff", elements: [] })); setSelectedId(null); }}><Plus className="size-4" /></IconBtn>
              <IconBtn label="Dupliquer la page" onClick={() => { commit((d) => insertPageAfter(d, { id: newId(), background: d.background, elements: d.elements.map((e) => ({ ...e, id: newId() })) })); setSelectedId(null); }}><CopyPlus className="size-4" /></IconBtn>
              <IconBtn label="Supprimer la page" disabled={pages.length <= 1} onClick={() => { commit((d) => removeActivePage(d)); setSelectedId(null); }}><Trash2 className="size-4" /></IconBtn>
            </div>
          </div>
        </div>
        {zipping && (
          <div aria-hidden className="pointer-events-none fixed -left-[100000px] top-0">
            {pages.map((p, i) => (
              <DesignCanvas key={p.id} ref={(n) => { zipRefs.current[i] = n; }} width={doc.width} height={doc.height} background={p.background} elements={p.elements} />
            ))}
          </div>
        )}

        <div className="absolute left-3 top-[76px] z-30 flex items-center gap-1.5">
          <IconBtn label={layersOpen ? "Masquer les calques" : "Afficher les calques"} active={layersOpen} onClick={() => { setLayersOpen((o) => !o); setElementsOpen(false); }} className="border bg-card/95 shadow-island"><Layers className="size-4" /></IconBtn>
          <IconBtn label={elementsOpen ? "Masquer les éléments" : "Bibliothèque d'éléments"} active={elementsOpen} onClick={() => { setElementsOpen((o) => !o); setLayersOpen(false); }} className="border bg-card/95 shadow-island"><LayoutGrid className="size-4" /></IconBtn>
        </div>
        {layersOpen && <LayersPanel elements={doc.elements} selectedId={selectedId} onSelect={(id) => { setSelectedId(id); setTool("select"); }} onUpdate={updateEl} onReorder={(id, direction) => reorder(direction, id)} onClose={() => setLayersOpen(false)} onLockOthers={() => commit((d) => ({ ...d, elements: d.elements.map((el) => el.id === selectedId ? el : { ...el, locked: true }) }))} />}
        {elementsOpen && <CommunityAssetsPanel onInsert={insertCommunityAsset} onClose={() => setElementsOpen(false)} disabled={ai.isPending || imageAI.isPending} />}
        <ImageAIDialog open={imageOpen} onOpenChange={setImageOpen} prompt={imagePrompt} onPromptChange={setImagePrompt} pending={imageAI.isPending} error={imageError} onGenerate={() => { if (imagePrompt.trim() && !imageAI.isPending && !ai.isPending) imageAI.mutate(imagePrompt.trim()); }} />
        <BrandKitDialog open={dialog === "brand"} onOpenChange={(o) => setDialog(o ? "brand" : null)} />
        <MultiFormatDialog open={dialog === "formats"} onOpenChange={(o) => setDialog(o ? "formats" : null)} doc={doc} name={name} />
        <ProductStudioDialog open={dialog === "product"} onOpenChange={(o) => setDialog(o ? "product" : null)} onInsertImage={insertProductImage} onInsertSticker={insertSticker} />
        <BulkCsvDialog open={dialog === "bulk"} onOpenChange={(o) => setDialog(o ? "bulk" : null)} doc={doc} name={name} />
        <RetouchStudioDialog
          open={retouchOpen}
          imageUrl={retouchImage}
          width={retouchSize.w}
          height={retouchSize.h}
          onClose={() => setRetouchOpen(false)}
          onApply={applyRetouch}
        />

        {/* Floating tool island */}
        <div className="absolute right-3 top-1/2 z-30 flex -translate-y-1/2 flex-col items-center gap-2">
          {islandOpen && (
            <div className="flex flex-col items-center gap-1 rounded-2xl border bg-card/95 p-1.5 shadow-island backdrop-blur">
              <IconBtn side="left" label="Sélection (V)" active={tool === "select"} onClick={() => setTool("select")}><MousePointer2 className="size-4" /></IconBtn>
              <IconBtn side="left" label="Masque précis (M) — entourez une zone puis décrivez la modification" active={tool === "mask"} onClick={() => { setTool("mask"); setSelectedId(null); }}><ScanLine className="size-4" /></IconBtn>
              <div className="my-1 h-px w-5 bg-border" />
              <IconBtn side="left" label="Image IA" disabled={ai.isPending || imageAI.isPending} onClick={() => { setImageError(null); setImageOpen(true); }}><ImagePlus className="size-4" /></IconBtn>
              <IconBtn side="left" label="Texte" onClick={() => addElement("text")}><Type className="size-4" /></IconBtn>
              <IconBtn side="left" label="Rectangle" onClick={() => addElement("rect")}><Square className="size-4" /></IconBtn>
              <IconBtn side="left" label="Cercle" onClick={() => addElement("ellipse")}><Circle className="size-4" /></IconBtn>
              <div className="my-1 h-px w-5 bg-border" />
              <label className="grid size-9 cursor-pointer place-items-center rounded-xl hover:bg-secondary" title="Couleur de fond">
                <span className="size-5 rounded-md border" style={{ background: doc.background }} />
                <input type="color" aria-label="Couleur de fond" className="sr-only" value={toHex(doc.background)} onChange={(e) => commit((d) => ({ ...d, background: e.target.value }))} />
              </label>
            </div>
          )}
          <IconBtn side="left" label={islandOpen ? "Masquer les outils" : "Afficher les outils"} onClick={() => setIslandOpen((o) => !o)} className="border bg-card/95 shadow-island">
            {islandOpen ? <PanelRightClose className="size-4" /> : <PanelRightOpen className="size-4" />}
          </IconBtn>
        </div>

        {/* Chat bar */}
        <div className="absolute inset-x-3 bottom-3 z-30 mx-auto max-w-2xl">
          {reply && !ai.isPending && (
            <div className="mb-2 flex items-start gap-2 rounded-2xl border bg-card/95 px-3 py-2 text-sm shadow-island backdrop-blur">
              <Sparkles className="mt-0.5 size-4 shrink-0 text-accent" />
              <p className="min-w-0 flex-1">{reply}</p>
              <button type="button" aria-label="Fermer" onClick={() => setReply(null)} className="text-muted-foreground hover:text-foreground"><X className="size-4" /></button>
            </div>
          )}
          {doc.elements.length === 0 && !prompt && !ai.isPending && (
            <div className="mb-2 flex gap-2 overflow-x-auto pb-1">
              {SUGGESTIONS.map((s) => (
                <button key={s} type="button" onClick={() => { setPrompt(s); textareaRef.current?.focus(); }} className="shrink-0 rounded-full border bg-card/95 px-3 py-1.5 text-xs text-muted-foreground shadow-island hover:text-foreground">
                  {s}
                </button>
              ))}
            </div>
          )}
          <div className={`rounded-2xl border bg-card p-2 shadow-island transition-colors ${region ? "border-accent" : ""}`}>
            {region && (
              <div className="mb-1.5 flex items-center gap-2 px-1">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent">
                  <ScanLine className="size-3" /> Zone masquée · {maskedIds.length} élément{maskedIds.length > 1 ? "s" : ""}
                </span>
                <button type="button" onClick={() => setRegion(null)} className="text-xs text-muted-foreground hover:text-foreground">Retirer</button>
              </div>
            )}
            {!region && selected && canEditElement(selected) && (
              <div className="mb-1.5 flex items-center gap-2 px-1">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent">
                  Élément ciblé : &laquo; {selected.name || selected.type} &raquo; · {selected.type}
                </span>
                <button type="button" onClick={() => setSelectedId(null)} className="inline-flex items-center gap-0.5 text-xs text-muted-foreground hover:text-foreground" aria-label="Détacher l'élément ciblé">
                  <X className="size-3" /> Détacher
                </button>
              </div>
            )}
            <div className="mb-1 flex items-center gap-2 px-1">
              <Sparkles className="size-3.5 shrink-0 text-accent" />
              <select
                aria-label="Modèle d'IA"
                value={model}
                onChange={(e) => setModel(e.target.value as AIModelId)}
                className="min-w-0 max-w-full truncate rounded-lg bg-secondary px-2 py-1 text-xs font-medium outline-hidden"
              >
                {(["Premium", "Équilibré", "Rapide"] as const).map((tier) => (
                  <optgroup key={tier} label={tier}>
                    {AI_MODELS.filter((m) => m.tier === tier).map((m) => (
                      <option key={m.id} value={m.id}>{m.label}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>
            <div className="flex items-end gap-2">
              <textarea
                ref={textareaRef}
                rows={1}
                value={prompt}
                onChange={(e) => {
                  setPrompt(e.target.value);
                  e.target.style.height = "auto";
                  e.target.style.height = `${Math.min(160, e.target.scrollHeight)}px`;
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
                }}
                placeholder={
                  region
                    ? "Que faire dans cette zone ? Supprimer, changer la couleur, remplacer par…"
                    : selected && canEditElement(selected)
                      ? "Décrivez la modification pour cet élément (texte, style, couleur, variation)…"
                      : doc.elements.length
                        ? "Décrivez une modification…"
                        : "Décrivez en détail le design que vous imaginez…"
                }
                aria-label="Décrire le design"
                className="max-h-40 min-h-10 flex-1 resize-none bg-transparent px-2 py-2 text-[15px] outline-hidden placeholder:text-muted-foreground"
              />
              <button
                type="button"
                onClick={send}
                disabled={!prompt.trim() || ai.isPending || imageAI.isPending}
                aria-label="Envoyer"
                className="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-accent text-accent-foreground transition-opacity disabled:opacity-40"
              >
                {ai.isPending ? <Loader2 className="size-4 animate-spin" /> : <ArrowUpRight className="size-4" />}
              </button>
            </div>
          </div>
        </div>
      </div>
    </TooltipProvider>
  );
}

function IconBtn({
  label, onClick, children, active, disabled, side = "bottom", className = "",
}: {
  label: string; onClick: () => void; children: React.ReactNode; active?: boolean; disabled?: boolean; side?: "bottom" | "left"; className?: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          type="button"
          aria-label={label}
          aria-pressed={active}
          onClick={onClick}
          disabled={disabled}
          className={`grid size-9 shrink-0 place-items-center rounded-xl transition-colors disabled:opacity-35 ${active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-secondary hover:text-foreground"} ${className}`}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent side={side} className="max-w-56">{label}</TooltipContent>
    </Tooltip>
  );
}

function toHex(c: string | undefined): string {
  if (c && /^#[0-9a-f]{6}$/i.test(c)) return c;
  if (c && /^#[0-9a-f]{3}$/i.test(c)) return `#${c[1]}${c[1]}${c[2]}${c[2]}${c[3]}${c[3]}`;
  return "#000000";
}
