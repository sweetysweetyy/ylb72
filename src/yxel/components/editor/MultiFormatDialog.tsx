import { yx } from "@/yxel/lib/db";
import { useMemo, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Download, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { reformat } from "@/yxel/lib/rebalance";
import type { DesignDoc } from "@/yxel/lib/design-types";
import { ArtboardThumb, captureZip } from "./ArtboardThumb";

const FORMATS = [
  { id: "square", label: "Carré 1:1", width: 1080, height: 1080 },
  { id: "story", label: "Story 9:16", width: 1080, height: 1920 },
  { id: "banner", label: "Bannière 16:9", width: 1920, height: 1080 },
] as const;

export function MultiFormatDialog({ open, onOpenChange, doc, name }: { open: boolean; onOpenChange: (o: boolean) => void; doc: DesignDoc; name: string }) {
  const [picked, setPicked] = useState<string[]>(FORMATS.map((f) => f.id));
  const [busy, setBusy] = useState<"zip" | "save" | null>(null);
  const refs = useRef<Record<string, HTMLDivElement | null>>({});
  const qc = useQueryClient();
  const navigate = useNavigate();

  const variants = useMemo(
    () => (open ? FORMATS.filter((f) => picked.includes(f.id)).map((f) => ({ ...f, doc: reformat(doc, f.width, f.height) })) : []),
    [open, picked, doc],
  );

  async function download() {
    setBusy("zip");
    try {
      await captureZip(variants.map((v) => ({ name: `${slug(name)}-${v.id}.png`, node: refs.current[v.id] ?? null, doc: v.doc })), `${slug(name)}-declinaisons.zip`);
    } catch { toast.error("L'export a échoué. Réessayez."); }
    finally { setBusy(null); }
  }

  async function save() {
    setBusy("save");
    try {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error("not signed in");
      const rows = variants.map((v) => ({
        user_id: u.user.id, name: `${name} — ${v.label}`, width: v.width, height: v.height, format_label: v.label,
        background: v.doc.background, elements: JSON.parse(JSON.stringify(v.doc.elements)),
      }));
      const { data, error } = await yx(supabase).from("yx_designs").insert(rows).select("id");
      if (error) throw error;
      await qc.invalidateQueries({ queryKey: ["yx_designs"] });
      toast.success(`${rows.length} déclinaison(s) créée(s) dans votre atelier.`);
      onOpenChange(false);
      const firstId = data[0]?.id;
      if (firstId && rows.length === 1) navigate({ to: "/yxel/design/$id", params: { id: firstId } });
    } catch { toast.error("Impossible d'enregistrer les déclinaisons."); }
    finally { setBusy(null); }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Décliner la campagne</DialogTitle>
          <DialogDescription>Adaptez ce design aux autres formats sans déformer les visuels.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-4">
          {FORMATS.map((f) => (
            <label key={f.id} className="flex items-center gap-2 text-sm">
              <Checkbox checked={picked.includes(f.id)} onCheckedChange={(c) => setPicked((p) => (c ? [...p, f.id] : p.filter((x) => x !== f.id)))} />
              {f.label} <span className="text-xs text-muted-foreground">{f.width}×{f.height}</span>
            </label>
          ))}
        </div>
        <div className="flex min-h-48 flex-wrap items-end justify-center gap-4 rounded-xl bg-secondary/50 p-4">
          {variants.length === 0 && <p className="self-center text-sm text-muted-foreground">Cochez au moins un format.</p>}
          {variants.map((v) => (
            <figure key={v.id} className="flex flex-col items-center gap-1">
              <ArtboardThumb ref={(n) => { refs.current[v.id] = n; }} doc={v.doc} box={220} />
              <figcaption className="text-xs text-muted-foreground">{v.label}</figcaption>
            </figure>
          ))}
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" disabled={!variants.length || busy !== null} onClick={download}>
            {busy === "zip" ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />} Télécharger (.zip)
          </Button>
          <Button disabled={!variants.length || busy !== null} onClick={save}>
            {busy === "save" ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} Créer les designs
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const slug = (s: string) => (s || "design").replace(/[^\w-]+/g, "-");
