import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { productStudio } from "@/yxel/lib/design-ai.functions";
import type { DesignElement } from "@/yxel/lib/design-types";

const SCENES = [
  { id: "cutout", label: "Détourage" },
  { id: "marble", label: "Studio marbre" },
  { id: "neon", label: "Podium néon" },
  { id: "outdoor", label: "Lumière extérieure" },
  { id: "wood", label: "Bois scandinave" },
] as const;
type Scene = (typeof SCENES)[number]["id"];

/** Ready-made e-commerce stickers, built from native shapes + text (no image). */
export const STICKERS: Array<{ label: string; parts: Array<Omit<DesignElement, "id">> }> = [
  { label: "-30%", parts: [
    { type: "ellipse", x: 0, y: 0, w: 220, h: 220, fill: "#E11D48" },
    { type: "text", x: 0, y: 70, w: 220, h: 80, text: "-30%", fontSize: 64, fontWeight: 800, fontFamily: "Inter Tight", color: "#FFFFFF", align: "center" },
  ] },
  { label: "Nouveau", parts: [
    { type: "rect", x: 0, y: 0, w: 260, h: 80, radius: 40, fill: "#111111" },
    { type: "text", x: 0, y: 20, w: 260, h: 40, text: "NOUVEAU", fontSize: 32, fontWeight: 700, fontFamily: "Inter Tight", color: "#FFFFFF", align: "center", letterSpacing: 4 },
  ] },
  { label: "Livraison offerte", parts: [
    { type: "rect", x: 0, y: 0, w: 360, h: 80, radius: 16, fill: "#10B981" },
    { type: "text", x: 0, y: 22, w: 360, h: 36, text: "Livraison offerte", fontSize: 30, fontWeight: 700, fontFamily: "Inter Tight", color: "#FFFFFF", align: "center" },
  ] },
  { label: "Best-seller", parts: [
    { type: "ellipse", x: 0, y: 0, w: 220, h: 220, fill: "#F59E0B" },
    { type: "text", x: 10, y: 75, w: 200, h: 70, text: "BEST\nSELLER", fontSize: 32, fontWeight: 800, fontFamily: "Inter Tight", color: "#111111", align: "center", lineHeight: 1.05 },
  ] },
  { label: "Soldes", parts: [
    { type: "rect", x: 0, y: 0, w: 300, h: 110, radius: 8, fill: "#FACC15" },
    { type: "text", x: 0, y: 25, w: 300, h: 60, text: "SOLDES", fontSize: 54, fontWeight: 900, fontFamily: "Inter Tight", color: "#111111", align: "center" },
  ] },
];

export function ProductStudioDialog({ open, onOpenChange, onInsertImage, onInsertSticker }: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onInsertImage: (src: string) => void;
  onInsertSticker: (parts: Array<Omit<DesignElement, "id">>, label: string) => void;
}) {
  const [source, setSource] = useState<string | null>(null);
  const [scene, setScene] = useState<Scene>("marble");
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const call = useServerFn(productStudio);
  const ai = useMutation({
    mutationFn: () => call({ data: { imageBase64: source ?? "", scene } }),
    onMutate: () => { setError(null); setResult(null); },
    onSuccess: (r) => (r.ok ? setResult(r.src) : setError(r.message)),
    onError: () => setError("Le traitement a échoué. Réessayez."),
  });

  function onFile(f: File) {
    if (f.size > 10_000_000) { setError("Image trop lourde (10 Mo max)."); return; }
    const reader = new FileReader();
    reader.onload = () => { setSource(String(reader.result)); setResult(null); setError(null); };
    reader.readAsDataURL(f);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Studio Produit</DialogTitle>
          <DialogDescription>Mettez en scène votre packshot ou ajoutez des stickers promo.</DialogDescription>
        </DialogHeader>
        <Tabs defaultValue="scene">
          <TabsList><TabsTrigger value="scene">Mise en scène IA</TabsTrigger><TabsTrigger value="stickers">Stickers e-commerce</TabsTrigger></TabsList>
          <TabsContent value="scene" className="space-y-3">
            <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed p-4 text-sm text-muted-foreground">
              {source ? <img src={source} alt="Photo produit" className="max-h-40 rounded-lg object-contain" /> : <><Upload className="size-6" /> Choisir une photo produit</>}
              <input type="file" accept="image/*" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ""; }} />
            </label>
            <div className="flex flex-wrap gap-2">
              {SCENES.map((s) => (
                <button key={s.id} type="button" onClick={() => setScene(s.id)} className={`rounded-full border px-3 py-1.5 text-sm ${scene === s.id ? "border-accent bg-accent/10 text-foreground" : "text-muted-foreground hover:bg-secondary"}`}>{s.label}</button>
              ))}
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            {result && <img src={result} alt="Résultat" className="mx-auto max-h-64 rounded-lg border object-contain" />}
            <div className="flex justify-end gap-2">
              <Button variant="outline" disabled={!source || ai.isPending} onClick={() => ai.mutate()}>
                {ai.isPending && <Loader2 className="size-4 animate-spin" />} {result ? "Régénérer" : "Générer"}
              </Button>
              <Button disabled={!result} onClick={() => { if (result) { onInsertImage(result); onOpenChange(false); } }}><Check className="size-4" /> Insérer</Button>
            </div>
          </TabsContent>
          <TabsContent value="stickers">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {STICKERS.map((s) => (
                <button key={s.label} type="button" onClick={() => { onInsertSticker(s.parts, s.label); onOpenChange(false); }} className="rounded-xl border p-3 text-sm font-medium hover:bg-secondary">
                  <span className="inline-block rounded-full px-3 py-1 text-white" style={{ background: s.parts[0]?.fill }}>{s.label}</span>
                </button>
              ))}
            </div>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
