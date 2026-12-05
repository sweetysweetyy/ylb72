import { yx } from "@/yxel/lib/db";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Palette, Plus, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { brandKitQuery, db, extractPalette } from "@/yxel/lib/brand";
import { FONTS } from "@/yxel/lib/design-types";

export function BrandKitDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const { data: kit, isLoading } = useQuery({ ...brandKitQuery(), enabled: open });
  const [name, setName] = useState("Mon Kit de Marque");
  const [colors, setColors] = useState<string[]>(["#1E293B", "#3B82F6", "#10B981"]);
  const [heading, setHeading] = useState("Inter");
  const [body, setBody] = useState("Inter");
  const [tone, setTone] = useState("");
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!kit) return;
    setName(kit.name); setColors(kit.colors.length ? kit.colors : ["#1E293B"]);
    setHeading(kit.fonts.heading); setBody(kit.fonts.body); setTone(kit.tone ?? ""); setLogoUrl(kit.logo_url);
  }, [kit]);

  async function onLogo(file: File) {
    setUploading(true);
    try {
      const local = URL.createObjectURL(file);
      const palette = await extractPalette(local, 5).catch(() => []);
      URL.revokeObjectURL(local);
      const { data: u } = await db.auth.getUser();
      if (!u.user) throw new Error("not signed in");
      const ext = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "png";
      const path = `${u.user.id}/logo-${crypto.randomUUID()}.${ext}`;
      const { error } = await db.storage.from("yxel-assets").upload(path, file, { contentType: file.type });
      if (error) throw error;
      setLogoUrl(db.storage.from("yxel-assets").getPublicUrl(path).data.publicUrl);
      if (palette.length >= 2) { setColors(palette.slice(0, 5)); toast.success("Couleurs extraites du logo."); }
    } catch {
      toast.error("Le logo n'a pas pu être envoyé.");
    } finally {
      setUploading(false);
    }
  }

  const save = useMutation({
    mutationFn: async () => {
      const { data: u } = await db.auth.getUser();
      if (!u.user) throw new Error("not signed in");
      const row = { name: name.trim() || "Mon Kit de Marque", colors, fonts: { heading, body }, tone: tone.trim() || null, logo_url: logoUrl, is_default: true };
      const { error } = kit
        ? await yx(db).from("yx_brand_kits").update(row).eq("id", kit.id)
        : await yx(db).from("yx_brand_kits").insert({ ...row, user_id: u.user.id });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["brand-kit"] });
      toast.success("Kit de marque enregistré. Il sera appliqué à toutes vos générations.");
      onOpenChange(false);
    },
    onError: () => toast.error("L'enregistrement du kit a échoué."),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Palette className="size-4 text-accent" /> Kit de Marque</DialogTitle>
          <DialogDescription>Votre charte est appliquée automatiquement à chaque génération IA.</DialogDescription>
        </DialogHeader>
        {isLoading ? <Loader2 className="mx-auto size-5 animate-spin text-muted-foreground" /> : (
          <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
            <div className="space-y-1.5">
              <label htmlFor="bk-name" className="text-sm font-medium">Nom</label>
              <input id="bk-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className="h-9 w-full rounded-md border bg-background px-3 text-sm outline-hidden focus:border-accent" />
            </div>
            <div className="space-y-1.5">
              <span className="text-sm font-medium">Logo</span>
              <div className="flex items-center gap-3">
                <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-lg border bg-secondary">
                  {logoUrl ? <img src={logoUrl} alt="Logo" className="size-full object-contain" /> : <Upload className="size-4 text-muted-foreground" />}
                </div>
                <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm hover:bg-secondary">
                  {uploading ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />} Importer un logo
                  <input type="file" accept="image/*" className="sr-only" disabled={uploading} onChange={(e) => { const f = e.target.files?.[0]; if (f) void onLogo(f); e.target.value = ""; }} />
                </label>
              </div>
              <p className="text-xs text-muted-foreground">Les couleurs dominantes du logo sont extraites automatiquement.</p>
            </div>
            <div className="space-y-1.5">
              <span className="text-sm font-medium">Couleurs (3 à 5)</span>
              <div className="flex flex-wrap items-center gap-2">
                {colors.map((c, i) => (
                  <div key={i} className="relative">
                    <label className="block size-10 cursor-pointer rounded-lg border" style={{ background: c }}>
                      <input type="color" aria-label={`Couleur ${i + 1}`} value={c.slice(0, 7)} onChange={(e) => setColors((cs) => cs.map((x, j) => (j === i ? e.target.value : x)))} className="sr-only" />
                    </label>
                    {colors.length > 1 && (
                      <button type="button" aria-label="Retirer la couleur" onClick={() => setColors((cs) => cs.filter((_, j) => j !== i))} className="absolute -right-1.5 -top-1.5 grid size-4 place-items-center rounded-full border bg-card text-muted-foreground hover:text-foreground"><X className="size-3" /></button>
                    )}
                  </div>
                ))}
                {colors.length < 5 && (
                  <button type="button" aria-label="Ajouter une couleur" onClick={() => setColors((cs) => [...cs, "#888888"])} className="grid size-10 place-items-center rounded-lg border border-dashed text-muted-foreground hover:text-foreground"><Plus className="size-4" /></button>
                )}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1.5 text-sm font-medium">Police des titres
                <select value={heading} onChange={(e) => setHeading(e.target.value)} className="h-9 w-full rounded-md border bg-background px-2 font-normal">{FONTS.map((f) => <option key={f}>{f}</option>)}</select>
              </label>
              <label className="space-y-1.5 text-sm font-medium">Police des textes
                <select value={body} onChange={(e) => setBody(e.target.value)} className="h-9 w-full rounded-md border bg-background px-2 font-normal">{FONTS.map((f) => <option key={f}>{f}</option>)}</select>
              </label>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="bk-tone" className="text-sm font-medium">Ton de marque</label>
              <input id="bk-tone" value={tone} onChange={(e) => setTone(e.target.value)} maxLength={200} placeholder="Chaleureux, premium, direct…" className="h-9 w-full rounded-md border bg-background px-3 text-sm outline-hidden focus:border-accent" />
            </div>
            <Button type="submit" className="w-full" disabled={save.isPending || uploading || colors.length < 3}>
              {save.isPending && <Loader2 className="animate-spin" />} Enregistrer le kit
            </Button>
            {colors.length < 3 && <p className="text-center text-xs text-muted-foreground">Choisissez au moins 3 couleurs.</p>}
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
