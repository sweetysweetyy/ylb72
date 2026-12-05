import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ImagePlus, Upload, Sparkles, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/guny/components/ui/button";
import { Input } from "@/guny/components/ui/input";
import { Textarea } from "@/guny/components/ui/textarea";
import { Label } from "@/guny/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { generateTemplateImage } from "@/guny/lib/ai.functions";
import { uploadTemplateImage, type GenerationTarget } from "@/guny/lib/email-assets";
import { gy } from "@/guny/lib/db";

export function TemplateImages({ target, disabled, onImage, onBusyChange }: { target: GenerationTarget; disabled: boolean; onImage: (url: string, alt: string, background: boolean) => void; onBusyChange: (busy: boolean) => void }) {
  const [prompt, setPrompt] = useState("");
  const [url, setUrl] = useState("");
  const [alt, setAlt] = useState("");
  const [background, setBackground] = useState(false);
  const [size, setSize] = useState<"1024x1024" | "1536x1024" | "1024x1536">("1536x1024");
  const file = useRef<HTMLInputElement>(null);
  const qc = useQueryClient();
  const generate = useServerFn(generateTemplateImage);
  const assets = useQuery({ queryKey: ["template-assets"], queryFn: async () => {
    const result = await gy(supabase).from("guny_template_assets").select("id,public_url,prompt,metadata").order("created_at", { ascending: false }).limit(50);
    if (result.error) throw result.error;
    return result.data;
  } });
  const generated = useMutation({ mutationFn: () => generate({ data: { target, prompt, size } }), onSuccess: async result => {
    if (!result.asset) return void toast.error(result.error ?? "Image indisponible");
    await qc.invalidateQueries({ queryKey: ["template-assets"] });
    onImage(result.asset.public_url, alt || prompt, background); setPrompt(""); toast.success("Image créée et enregistrée");
  }, onError: () => toast.error("La génération n’a pas abouti. Votre demande est conservée.") });
  const upload = useMutation({ mutationFn: (f: File) => uploadTemplateImage(f, target), onSuccess: async result => {
    await qc.invalidateQueries({ queryKey: ["template-assets"] }); onImage(result.public_url, alt, background); toast.success("Image importée");
  }, onError: e => toast.error(e.message) });
  const busy = disabled || generated.isPending || upload.isPending;
  useEffect(() => { onBusyChange(generated.isPending || upload.isPending); }, [generated.isPending, upload.isPending, onBusyChange]);
  return <div className="space-y-3 border-t pt-4">
    <h3 className="flex items-center gap-2 font-medium"><ImagePlus className="size-4" /> Images</h3>
    <div className="flex gap-1"><Button size="sm" variant={!background ? "secondary" : "ghost"} disabled={busy} onClick={() => setBackground(false)}>Image</Button><Button size="sm" variant={background ? "secondary" : "ghost"} disabled={busy} onClick={() => setBackground(true)}>Fond de section</Button></div>
    {background && <p className="text-xs text-muted-foreground">Les fonds d’image peuvent ne pas s’afficher dans certaines messageries.</p>}
    <Input aria-label="Texte alternatif de l’image" placeholder="Texte alternatif" value={alt} disabled={busy} onChange={e => setAlt(e.target.value)} />
    <div className="flex gap-2"><Input type="url" aria-label="URL de l’image" placeholder="https://…" value={url} disabled={busy} onChange={e => setUrl(e.target.value)} /><Button size="icon" variant="outline" aria-label="Insérer l’image par URL" disabled={busy || !/^https:\/\//i.test(url)} onClick={() => { onImage(url, alt, background); setUrl(""); }}><ImagePlus className="size-4" /></Button></div>
    <Button variant="outline" className="w-full" disabled={busy} onClick={() => file.current?.click()}>{upload.isPending ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />} Importer une image</Button>
    <input ref={file} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" aria-label="Fichier image" onChange={e => { const f = e.target.files?.[0]; if (f) upload.mutate(f); e.target.value = ""; }} />
    <Textarea aria-label="Description du visuel à générer" rows={3} placeholder="Décrivez le visuel souhaité…" value={prompt} maxLength={4000} disabled={busy} onChange={e => setPrompt(e.target.value)} />
    <Label htmlFor="image-size">Format</Label><select id="image-size" className="w-full rounded-md border bg-background px-3 py-2 text-sm" disabled={busy} value={size} onChange={e => { const v = e.target.value; if (v === "1024x1024" || v === "1536x1024" || v === "1024x1536") setSize(v); }}><option value="1536x1024">Paysage</option><option value="1024x1024">Carré</option><option value="1024x1536">Portrait</option></select>
    <Button className="w-full" disabled={busy || prompt.trim().length < 3} onClick={() => generated.mutate()}>{generated.isPending ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Générer avec GPT Image 2</Button>
    {assets.isError && <p className="text-xs text-destructive">La bibliothèque n’a pas pu être chargée.</p>}
    {(assets.data?.length ?? 0) > 0 && <><h4 className="text-sm font-medium">Bibliothèque</h4><div className="grid max-h-56 grid-cols-3 gap-2 overflow-y-auto">{assets.data?.map(asset => <Button key={asset.id} variant="outline" className="aspect-square h-auto overflow-hidden p-0" aria-label="Utiliser cette image" disabled={busy} onClick={() => onImage(asset.public_url, alt || asset.prompt || "", background)}><img src={asset.public_url} alt={asset.prompt ?? "Image importée"} loading="lazy" className="h-full w-full object-cover" /></Button>)}</div></>}
  </div>;
}