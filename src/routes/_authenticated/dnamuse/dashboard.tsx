import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowUp, Menu, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { dna } from "@/dnamuse/lib/db";
import { generateKit, generateMood, refineKit } from "@/dnamuse/lib/brand.functions";
import { googleFontsHref, TARGET_LABELS, type RefineTarget } from "@/dnamuse/lib/kit";
import { Board, type BoardItem, type Pos } from "@/dnamuse/components/Board";
import {
  AnalysisCard, ApplicationsCard, BriefCard, ExportCard, ImageryCard, LogoCard, PaletteCard, TypographyCard, VoiceCard,
} from "@/dnamuse/components/cards";
import type { DnaBrandRow } from "@/dnamuse/types";

export const Route = createFileRoute("/_authenticated/dnamuse/dashboard")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "DNA Muse — Studio d'identité de marque" },
      { name: "description", content: "Votre tableau d'identité de marque : logo, couleurs, typographie et ton." },
      { property: "og:title", content: "DNA Muse — Studio d'identité de marque" },
      { property: "og:description", content: "Construisez et affinez votre identité de marque sur un tableau infini." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: DnaMuseStudio,
});

const DEFAULT_LAYOUT: Record<string, Pos> = {
  brief: { x: 0, y: 0 }, analysis: { x: 0, y: 250 },
  logo: { x: 380, y: 0 },
  palette: { x: 940, y: 0 }, typography: { x: 940, y: 470 },
  voice: { x: 1440, y: 0 }, imagery: { x: 1440, y: 520 },
  applications: { x: 1880, y: 0 }, export: { x: 1880, y: 470 },
};

function DnaMuseStudio() {
  const { user } = Route.useRouteContext();
  const userId = user.id;
  const qc = useQueryClient();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [text, setText] = useState("");
  const [target, setTarget] = useState<RefineTarget>("all");
  const [busy, setBusy] = useState<null | "kit" | "mood">(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const gen = useServerFn(generateKit);
  const ref = useServerFn(refineKit);
  const mood = useServerFn(generateMood);

  const { data: brands = [] } = useQuery({
    queryKey: ["dna_brands", userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await dna(supabase).from("dna_brands").select("*").order("updated_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as DnaBrandRow[];
    },
  });

  useEffect(() => {
    if (!userId) return;
    const ch = supabase
      .channel(`dna-brands-${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "dna_brands", filter: `user_id=eq.${userId}` },
        () => qc.invalidateQueries({ queryKey: ["dna_brands", userId] }))
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [userId, qc]);

  useEffect(() => {
    if (!activeId && brands[0]) setActiveId(brands[0].id);
  }, [brands, activeId]);

  const brand = brands.find((b) => b.id === activeId) ?? null;
  const kit = brand?.kit ?? null;
  const layout = useMemo(() => ({ ...DEFAULT_LAYOUT, ...(brand?.layout ?? {}) }), [brand?.layout]);

  useEffect(() => {
    const href = googleFontsHref(kit);
    if (!href) return;
    const l = document.createElement("link");
    l.rel = "stylesheet"; l.href = href;
    document.head.appendChild(l);
    return () => { l.remove(); };
  }, [kit?.typography.heading.family, kit?.typography.body.family]); // eslint-disable-line react-hooks/exhaustive-deps

  async function newBrand() {
    const { data, error } = await dna(supabase).from("dna_brands").insert({ name: "Nouvelle marque" }).select().single();
    if (error || !data) { toast.error(error?.message ?? "Erreur création"); return; }
    await qc.invalidateQueries({ queryKey: ["dna_brands", userId] });
    setActiveId(data.id);
    setDrawer(false);
    setTimeout(() => inputRef.current?.focus(), 50);
  }

  async function removeBrand(id: string) {
    if (!confirm("Supprimer cette marque ?")) return;
    await dna(supabase).from("dna_brands").delete().eq("id", id);
    if (id === activeId) setActiveId(null);
    qc.invalidateQueries({ queryKey: ["dna_brands", userId] });
  }

  async function moveCard(id: string, pos: Pos) {
    if (!brand) return;
    const next = { ...(brand.layout ?? {}), [id]: pos };
    qc.setQueryData<DnaBrandRow[]>(["dna_brands", userId], (old) => old?.map((b) => (b.id === brand.id ? { ...b, layout: next } : b)));
    await dna(supabase).from("dna_brands").update({ layout: next }).eq("id", brand.id);
  }

  async function submit() {
    const value = text.trim();
    if (!value || busy) return;
    let id = brand?.id;
    if (!id) {
      const { data, error } = await dna(supabase).from("dna_brands").insert({ name: "Nouvelle marque" }).select().single();
      if (error || !data) { toast.error(error?.message ?? "Erreur création"); return; }
      id = data.id; setActiveId(id);
    }
    setBusy("kit");
    try {
      if (!kit) await gen({ data: { brandId: id, brief: value } });
      else await ref({ data: { brandId: id, target, instruction: value } });
      setText("");
      await qc.invalidateQueries({ queryKey: ["dna_brands", userId] });
      toast.success(kit ? `${TARGET_LABELS[target]} mis à jour` : "Identité générée");
    } catch (e) {
      toast.error((e as Error).message);
    } finally { setBusy(null); }
  }

  async function makeMood() {
    if (!brand) return;
    setBusy("mood");
    try { await mood({ data: { brandId: brand.id } }); await qc.invalidateQueries({ queryKey: ["dna_brands", userId] }); }
    catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  }

  const focusRefine = (t: RefineTarget) => { setTarget(t); inputRef.current?.focus(); };

  const items: BoardItem[] = kit && brand ? [
    { id: "brief", width: 340, render: (d) => <BriefCard brief={brand.brief} onDrag={d} /> },
    { id: "analysis", width: 340, render: (d) => <AnalysisCard kit={kit} onDrag={d} refine={focusRefine} /> },
    { id: "logo", width: 520, render: (d) => <LogoCard kit={kit} onDrag={d} refine={focusRefine} /> },
    { id: "palette", width: 460, render: (d) => <PaletteCard kit={kit} onDrag={d} refine={focusRefine} /> },
    { id: "typography", width: 460, render: (d) => <TypographyCard kit={kit} onDrag={d} refine={focusRefine} /> },
    { id: "voice", width: 400, render: (d) => <VoiceCard kit={kit} onDrag={d} refine={focusRefine} /> },
    { id: "imagery", width: 400, render: (d) => <ImageryCard kit={kit} onDrag={d} refine={focusRefine} onGenerate={makeMood} busy={busy === "mood"} /> },
    { id: "applications", width: 380, render: (d) => <ApplicationsCard kit={kit} onDrag={d} /> },
    { id: "export", width: 380, render: (d) => <ExportCard kit={kit} onDrag={d} /> },
  ] : [];

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 px-4 py-4">
        <span className="dna-bg-holo size-5 rounded-full" />
        <span className="text-sm font-medium">DNA Muse</span>
        <button onClick={() => setDrawer(false)} className="ml-auto rounded-full p-1 md:hidden"><X className="size-4" /></button>
      </div>
      <button onClick={newBrand} className="mx-3 flex items-center gap-2 rounded-xl border bg-secondary px-3 py-2 text-sm hover:bg-accent">
        <Plus className="size-4" /> Nouvelle marque
      </button>
      <p className="mt-5 px-4 text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Mes marques</p>
      <ul className="mt-2 flex-1 space-y-0.5 overflow-auto px-2">
        {brands.map((b) => (
          <li key={b.id} className={`group flex items-center rounded-xl ${b.id === activeId ? "bg-accent" : "hover:bg-secondary"}`}>
            <button onClick={() => { setActiveId(b.id); setDrawer(false); }} className="flex min-w-0 flex-1 items-center gap-2 px-3 py-2 text-left text-sm">
              <span className="size-3 shrink-0 rounded-full" style={{ background: b.kit?.palette?.[0]?.hex ?? "var(--muted-foreground)" }} />
              <span className="truncate">{b.name}</span>
            </button>
            <button onClick={() => removeBrand(b.id)} className="mr-1 rounded-lg p-1.5 text-muted-foreground opacity-0 group-hover:opacity-100 hover:text-destructive" aria-label="Supprimer">
              <Trash2 className="size-3.5" />
            </button>
          </li>
        ))}
      </ul>
      <Link to="/dashboard" className="m-3 flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-muted-foreground hover:bg-secondary">
        <ArrowLeft className="size-4" /> Retour au Laboratoire
      </Link>
    </div>
  );

  return (
    <div className="dna-aurora fixed inset-0 overflow-hidden">
      {kit && brand ? (
        <Board items={items} layout={layout} onMove={moveCard} fitKey={brand.id} />
      ) : (
        <div className="dna-board-grid absolute inset-0 flex items-center justify-center px-6" style={{ backgroundSize: "24px 24px" }}>
          <div className="max-w-xl pb-40 text-center">
            <h1 className="font-serif text-4xl md:text-6xl">
              {busy ? <span className="dna-text-holo">Analyse en cours…</span> : <>Quelle marque <span className="dna-text-holo italic">créons-nous</span> ?</>}
            </h1>
            <p className="mt-4 text-sm text-muted-foreground">
              {busy ? "Stratégie, logo, palette, typographie et ton sont en construction." : "Décrivez l'activité, la cible, les valeurs et l'ambiance souhaitée. Plus c'est précis, meilleur sera le kit."}
            </p>
            {busy && <div className="dna-thinking-bar mx-auto mt-8 h-1 w-48 rounded-full bg-secondary" />}
          </div>
        </div>
      )}

      <aside className="dna-glass-strong absolute top-3 bottom-3 left-3 z-30 hidden w-60 rounded-3xl md:block">{sidebar}</aside>
      {drawer && (
        <div className="fixed inset-0 z-40 bg-background/60 md:hidden" onClick={() => setDrawer(false)}>
          <aside className="dna-glass-strong absolute top-3 bottom-3 left-3 w-64 rounded-3xl" onClick={(e) => e.stopPropagation()}>{sidebar}</aside>
        </div>
      )}

      <div className="dna-glass absolute top-3 left-3 z-20 flex items-center gap-3 rounded-full py-1.5 pr-4 pl-1.5 md:left-[17rem]">
        <button onClick={() => setDrawer(true)} className="rounded-full p-2 hover:bg-accent md:hidden" aria-label="Menu"><Menu className="size-4" /></button>
        <span className="max-w-[40vw] truncate text-sm font-medium md:pl-3">{brand?.name ?? "Aucune marque"}</span>
        {kit && <span className="hidden truncate text-xs text-muted-foreground md:inline">{kit.tagline}</span>}
      </div>

      <div className="absolute inset-x-3 bottom-3 z-20 md:left-[17rem] md:right-auto md:w-[min(640px,calc(100vw-20rem))] md:translate-x-[calc((100vw-17rem-min(640px,calc(100vw-20rem)))/2-0.75rem)]">
        <div className={`dna-glass-strong dna-holo-ring rounded-3xl p-2 ${busy === "kit" ? "dna-thinking-bar" : ""}`}>
          {kit && (
            <div className="flex gap-1 overflow-x-auto px-1 pt-1 pb-2">
              {(Object.keys(TARGET_LABELS) as RefineTarget[]).map((t) => (
                <button key={t} onClick={() => setTarget(t)}
                  className={`shrink-0 rounded-full px-3 py-1 text-xs ${t === target ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground hover:text-foreground"}`}>
                  {TARGET_LABELS[t]}
                </button>
              ))}
            </div>
          )}
          <div className="flex items-end gap-2">
            <textarea
              ref={inputRef}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); } }}
              rows={kit ? 1 : 3}
              placeholder={kit ? `Affiner : ${TARGET_LABELS[target].toLowerCase()} — ex. « plus minimaliste, symbole plus rond »` : "Ex. Une marque de café de spécialité à La Réunion, éco-responsable, pour jeunes actifs urbains, ambiance chaleureuse et moderne…"}
              className="max-h-40 min-h-11 flex-1 resize-none bg-transparent px-3 py-2.5 text-sm outline-none placeholder:text-muted-foreground"
              disabled={!!busy}
            />
            <button onClick={submit} disabled={!!busy || !text.trim()} aria-label="Envoyer"
              className="mb-1 mr-1 flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground disabled:opacity-40">
              <ArrowUp className="size-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}