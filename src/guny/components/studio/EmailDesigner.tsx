import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Copy, Loader2, Sparkles, Trash2, CheckCircle2 } from "lucide-react";
import { Button } from "@/guny/components/ui/button";
import { Input } from "@/guny/components/ui/input";
import { Label } from "@/guny/components/ui/label";
import { Textarea } from "@/guny/components/ui/textarea";
import { EmailCanvas } from "@/guny/components/studio/EmailCanvas";
import { BLOCK_LABELS, normalizeDesign, newBlock, type EmailDesign, type Block } from "@/guny/lib/email-design";
import { generateDesign, modifyDesign } from "@/guny/lib/ai.functions";
import { TemplateImages } from "./TemplateImages";
import { FreeEmailCanvas } from "./FreeEmailCanvas";
import { setSectionImage, setSectionLink, type GenerationTarget, type SelectedElement } from "@/guny/lib/email-assets";
import { supabase } from "@/integrations/supabase/client";
import { gy } from "@/guny/lib/db";

const SUGGESTIONS = ["Newsletter mensuelle pour une boutique de café, ton chaleureux", "Promo -30% Black Friday pour une marque de mode, style audacieux noir et or", "Invitation à un webinar B2B, sobre et professionnel"];

export function DesignStep({ design, setDesign, next, target }: { design: EmailDesign; setDesign: (d: EmailDesign) => void; next: () => void; target: GenerationTarget }) {
  const gen = useServerFn(generateDesign);
  const mod = useServerFn(modifyDesign);
  const [prompt, setPrompt] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const [element, setElement] = useState<SelectedElement | null>(null);
  const [imageBusy, setImageBusy] = useState(false);
  const qc = useQueryClient();
  const revisions = useQuery({ queryKey: ["template-revisions", target.templateId], enabled: Boolean(target.templateId), queryFn: async () => {
    if (!target.templateId) return [];
    const r = await gy(supabase).from("guny_template_revisions").select("id,instruction,design,created_at").eq("template_id", target.templateId).order("created_at", { ascending: false }).limit(20);
    if (r.error) throw r.error;
    return r.data;
  } });
  const selBlock = design.blocks.find((b) => b.id === sel);
  const run = useMutation({
    mutationFn: async () => design.blocks.length === 0 ? gen({ data: { prompt, target } }) : mod({ data: { design, instruction: prompt, blockId: sel, target } }),
    onSuccess: (r) => {
      if (r.error || !r.design) return void toast.error(r.error ?? "Erreur");
      setDesign(r.design); setHistory((h) => [prompt, ...h].slice(0, 8)); setPrompt("");
      void qc.invalidateQueries({ queryKey: ["template-revisions", target.templateId] });
    },
    onError: () => toast.error("La génération a échoué"),
  });
  const move = (dir: -1 | 1) => {
    const i = design.blocks.findIndex((b) => b.id === sel); const j = i + dir;
    if (i < 0 || j < 0 || j >= design.blocks.length) return;
    const blocks = [...design.blocks];
    const current = blocks[i], adjacent = blocks[j];
    if (!current || !adjacent) return;
    blocks[i] = adjacent; blocks[j] = current; setDesign({ ...design, blocks });
  };
  const empty = design.blocks.length === 0;
  const busy = run.isPending || imageBusy;
  const select = (id: string | null) => { if (!busy) { setSel(id); setElement(null); } };
  const applyImage = (url: string, alt: string, background: boolean) => {
    if (!selBlock) return;
    if (selBlock.type === "html") setDesign({ ...design, blocks: design.blocks.map(b => b.id === selBlock.id ? { ...b, html: setSectionImage(b.html ?? "", element?.kind === "image" ? element.index : null, url, alt, background) } : b) });
    else if (selBlock.type === "image") setDesign({ ...design, blocks: design.blocks.map(b => b.id === selBlock.id ? { ...b, imageUrl: url, text: alt } : b) });
    else { const blocks = [...design.blocks]; blocks.splice(blocks.findIndex(b => b.id === selBlock.id) + 1, 0, { ...newBlock("image"), imageUrl: url, text: alt }); setDesign({ ...design, blocks }); }
  };
  return (
    <div className="grid gap-6 lg:grid-cols-[380px_minmax(0,1fr)]">
      <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
        <div className="rounded-2xl border bg-card p-5">
          <h2 className="font-display text-2xl">{empty ? "Décrivez votre email" : selBlock ? `Modifier : ${BLOCK_LABELS[selBlock.type]}` : "Modification globale"}</h2>
          <p className="mb-3 text-sm text-muted-foreground">{empty ? "Sujet, ton, couleurs, contenu souhaité…" : selBlock ? "Dites à l'IA ce qu'il faut changer sur cet élément." : "Cliquez un élément de l'aperçu pour le cibler, ou modifiez l'ensemble."}</p>
          <Textarea rows={4} value={prompt} maxLength={4000} disabled={busy} onChange={(e) => setPrompt(e.target.value)} placeholder={empty ? "Ex : newsletter pour une librairie…" : "Ex : ajoute une bordure et un badge à cette section"} />
          <Button className="mt-3 w-full" disabled={prompt.trim().length < 3 || busy} onClick={() => run.mutate()}>
            {run.isPending ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} {empty ? "Générer le modèle" : "Appliquer"}
          </Button>
          {empty && <div className="mt-4 space-y-2">{SUGGESTIONS.map((s) => <button key={s} onClick={() => setPrompt(s)} className="block w-full rounded-lg border p-2 text-left text-xs text-muted-foreground hover:border-primary hover:text-foreground">{s}</button>)}</div>}
          {selBlock && <TemplateImages target={target} disabled={run.isPending} onBusyChange={setImageBusy} onImage={applyImage} />}
          {element?.kind === "link" && selBlock?.type === "html" && <div className="mt-3 space-y-2"><Label>Adresse du lien</Label><Input value={element.url} disabled={busy} onChange={e => setElement({ ...element, url: e.target.value })} /><Button variant="outline" disabled={busy} onClick={() => setDesign({ ...design, blocks: design.blocks.map(b => b.id === element.sectionId ? { ...b, html: setSectionLink(b.html ?? "", element.index, element.url) } : b) })}>Enregistrer le lien</Button></div>}
        </div>
        {selBlock && (
          <div className={`flex flex-wrap gap-2 rounded-2xl border bg-card p-3 ${busy ? "pointer-events-none opacity-60" : ""}`}>
            <Button variant="outline" size="sm" onClick={() => move(-1)}><ArrowUp className="size-4" /></Button>
            <Button variant="outline" size="sm" onClick={() => move(1)}><ArrowDown className="size-4" /></Button>
            <Button variant="outline" size="sm" onClick={() => { const i = design.blocks.findIndex((b) => b.id === sel); const blocks = [...design.blocks]; blocks.splice(i + 1, 0, { ...selBlock, id: Math.random().toString(36).slice(2, 10) }); setDesign({ ...design, blocks }); }}><Copy className="size-4" /> Dupliquer</Button>
            <Button variant="outline" size="sm" onClick={() => { setDesign({ ...design, blocks: design.blocks.filter((b) => b.id !== sel) }); setSel(null); }}><Trash2 className="size-4" /> Supprimer</Button>
          </div>
        )}
        {history.length > 0 && <div className="rounded-2xl border bg-card p-4 text-xs text-muted-foreground"><div className="mb-2 font-medium text-foreground">Demandes récentes</div>{history.map((h, i) => <div key={i} className="truncate">• {h}</div>)}</div>}
        {(revisions.data?.length ?? 0) > 0 && <div className="space-y-2 border-t pt-3"><Label htmlFor="revision">Versions enregistrées</Label><select id="revision" className="w-full rounded-md border bg-background p-2 text-sm" disabled={busy} value="" onChange={e => { const r = revisions.data?.find(r => r.id === e.target.value); if (r) { setDesign(normalizeDesign(r.design)); setSel(null); toast.success("Version restaurée"); } }}><option value="">Restaurer une version…</option>{revisions.data?.map(r => <option key={r.id} value={r.id}>{new Date(r.created_at).toLocaleString("fr-FR")} — {r.instruction?.slice(0, 55)}</option>)}</select></div>}
        {!empty && <Button size="lg" variant="secondary" disabled={busy} className="w-full" onClick={next}>Le visuel me plaît → Rédiger les textes</Button>}
      </aside>
      <section className="relative">
        {empty ? (
          <div className="grid min-h-[60vh] place-items-center rounded-2xl border-2 border-dashed text-center text-muted-foreground">
            {run.isPending ? <div className="flex flex-col items-center gap-2"><Loader2 className="size-6 animate-spin text-primary" />L'IA compose votre email…</div> : <div><Sparkles className="mx-auto mb-2 size-6" />Votre aperçu apparaîtra ici</div>}
          </div>
        ) : (
          <div className={busy ? "pointer-events-none opacity-60 transition" : "transition"}>{design.blocks.some(b => b.type === "html") ? <FreeEmailCanvas design={design} selected={sel} onSelect={select} onChange={setDesign} onElement={setElement} /> : <EmailCanvas design={design} selected={sel} onSelect={select} />}</div>
        )}
      </section>
    </div>
  );
}

export function TextsStep({ design, setDesign, next, target, finishLabel = "Valider le modèle" }: { design: EmailDesign; setDesign: (d: EmailDesign) => void; next: () => void; target: GenerationTarget; finishLabel?: string }) {
  if (design.blocks.some(b => b.type === "html")) return <FreeTexts design={design} setDesign={setDesign} next={next} target={target} finishLabel={finishLabel} />;
  const upd = (id: string, patch: Partial<Block>) => setDesign({ ...design, blocks: design.blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)) });
  const editable = design.blocks.filter((b) => b.type !== "divider" && b.type !== "spacer");
  return (
    <div className="grid gap-6 lg:grid-cols-[420px_minmax(0,1fr)]">
      <aside className="space-y-3">
        <h2 className="font-display text-3xl">Rédaction</h2>
        {editable.map((b) => (
          <div key={b.id} className="space-y-2 rounded-2xl border bg-card p-4">
            <Label className="text-xs uppercase tracking-wide text-muted-foreground">{BLOCK_LABELS[b.type]}</Label>
            {b.type === "image" ? (
              <><Input value={b.imageUrl} placeholder="URL de l'image (https://…)" onChange={(e) => upd(b.id, { imageUrl: e.target.value })} /><Input value={b.text} placeholder="Texte alternatif" onChange={(e) => upd(b.id, { text: e.target.value })} /></>
            ) : b.type === "button" ? (
              <><Input value={b.text} placeholder="Libellé du bouton" onChange={(e) => upd(b.id, { text: e.target.value })} />
                <Input value={b.url} placeholder="https://votre-lien.com" onChange={(e) => upd(b.id, { url: e.target.value })} />
                <div className="flex items-center gap-2 text-xs"><Label htmlFor={`c-${b.id}`}>Couleur</Label><input id={`c-${b.id}`} type="color" value={b.bgColor || design.accentColor} onChange={(e) => upd(b.id, { bgColor: e.target.value })} />
                  {!/^https?:\/\/.+\..+/.test(b.url) && <span className="text-destructive">Lien invalide</span>}</div></>
            ) : (
              <Textarea rows={b.type === "text" ? 4 : 2} value={b.text} onChange={(e) => upd(b.id, { text: e.target.value })} />
            )}
          </div>
        ))}
        <Button size="lg" className="w-full" onClick={next}><CheckCircle2 className="size-4" /> {finishLabel}</Button>
      </aside>
      <section className="lg:sticky lg:top-24 lg:self-start"><EmailCanvas design={design} /></section>
    </div>
  );
}

function FreeTexts({ design, setDesign, next, target, finishLabel }: { design: EmailDesign; setDesign: (d: EmailDesign) => void; next: () => void; target: GenerationTarget; finishLabel: string }) {
  const [sel, setSel] = useState<string | null>(null);
  const [element, setElement] = useState<SelectedElement | null>(null);
  const [busy, setBusy] = useState(false);
  const block = design.blocks.find(b => b.id === sel);
  return <div className="grid gap-6 lg:grid-cols-[380px_minmax(0,1fr)]"><aside className="space-y-4 lg:sticky lg:top-24 lg:self-start"><h2 className="font-display text-3xl">Rédaction</h2>
    {block && <TemplateImages target={target} disabled={false} onBusyChange={setBusy} onImage={(url, alt, background) => setDesign({ ...design, blocks: design.blocks.map(b => b.id === block.id ? { ...b, html: setSectionImage(b.html ?? "", element?.kind === "image" ? element.index : null, url, alt, background) } : b) })} />}
    {element?.kind === "link" && <div className="space-y-2"><Label>Adresse du lien</Label><Input value={element.url} disabled={busy} onChange={e => setElement({ ...element, url: e.target.value })} /><Button variant="outline" disabled={busy} onClick={() => setDesign({ ...design, blocks: design.blocks.map(b => b.id === element.sectionId ? { ...b, html: setSectionLink(b.html ?? "", element.index, element.url) } : b) })}>Enregistrer le lien</Button></div>}
    <Button size="lg" className="w-full" disabled={busy} onClick={next}><CheckCircle2 className="size-4" />{finishLabel}</Button></aside>
    <section className={busy ? "pointer-events-none opacity-60" : ""}><FreeEmailCanvas design={design} selected={sel} onSelect={id => { setSel(id); setElement(null); }} onElement={setElement} onChange={setDesign} /></section></div>;
}

