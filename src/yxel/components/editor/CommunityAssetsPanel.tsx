import { yx } from "@/yxel/lib/db";
import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Search, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { generateDesignImage } from "@/yxel/lib/design-ai.functions";
import type { DesignElement } from "@/yxel/lib/design-types";
import { Button } from "@/components/ui/button";

export interface CommunityAsset {
  id: string;
  prompt: string;
  type: string;
  preview_url: string;
  element_data: Partial<DesignElement>;
  tags: string[];
}

const communityTable = () => yx(supabase).from("yx_community_assets");

export function CommunityAssetsPanel({
  onInsert,
  onClose,
  disabled,
}: {
  onInsert: (asset: Partial<DesignElement>, label: string) => void;
  onClose: () => void;
  disabled?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [assets, setAssets] = useState<CommunityAsset[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const t = setTimeout(async () => {
      setLoading(true);
      const q = query.trim();
      let req = communityTable().select("id,prompt,type,preview_url,element_data,tags").order("created_at", { ascending: false }).limit(30);
      if (q) req = req.ilike("prompt", `%${q}%`);
      const { data, error } = await req;
      if (!active) return;
      if (!error && Array.isArray(data)) setAssets(data as unknown as CommunityAsset[]);
      setLoading(false);
    }, 200);
    return () => { active = false; clearTimeout(t); };
  }, [query]);

  const genImage = useServerFn(generateDesignImage);
  const generate = useMutation({
    mutationFn: async (promptText: string) => {
      const res = await genImage({ data: { prompt: promptText } });
      if (!res.ok) throw new Error(res.message);
      const { data: userRes } = await supabase.auth.getUser();
      const elementData: Partial<DesignElement> = { type: "image", src: res.src, fit: "contain", name: promptText.slice(0, 50) };
      const tags = promptText.toLowerCase().split(/\s+/).filter((w) => w.length > 2).slice(0, 6);
      const { data: inserted } = await communityTable()
        .insert({ user_id: userRes.user?.id ?? null, prompt: promptText, type: "image", preview_url: res.src, element_data: elementData, tags } as never)
        .select("id,prompt,type,preview_url,element_data,tags")
        .single();
      return { src: res.src, elementData, promptText, inserted: inserted as unknown as CommunityAsset | null };
    },
    onSuccess: ({ elementData, promptText, inserted }) => {
      if (inserted) setAssets((prev) => [inserted, ...prev]);
      onInsert(elementData, promptText);
      toast.success("Élément généré et partagé avec la communauté.");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "La génération a échoué."),
  });

  return (
    <aside aria-label="Bibliothèque d'éléments" className="absolute bottom-[132px] left-3 top-[122px] z-30 flex w-64 flex-col rounded-2xl border bg-card/95 p-2 shadow-island backdrop-blur">
      <div className="mb-2 flex items-center justify-between px-1">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Éléments</span>
        <button type="button" aria-label="Fermer les éléments" onClick={onClose} className="rounded-lg p-1 text-muted-foreground hover:bg-secondary hover:text-foreground">
          <X className="size-3.5" />
        </button>
      </div>
      <div className="relative mb-2">
        <Search className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Rechercher un élément…"
          aria-label="Rechercher un élément"
          className="h-8 w-full rounded-lg border bg-background pl-8 pr-2 text-xs outline-hidden focus:border-accent"
        />
      </div>
      <div className="flex-1 overflow-y-auto pr-0.5">
        {loading ? (
          <div className="grid place-items-center py-8 text-xs text-muted-foreground"><Loader2 className="size-4 animate-spin" /></div>
        ) : assets.length === 0 ? (
          <p className="px-2 py-6 text-center text-xs text-muted-foreground">Aucun élément trouvé dans la bibliothèque.</p>
        ) : (
          <div className="grid grid-cols-2 gap-1.5">
            {assets.map((asset) => (
              <button
                key={asset.id}
                type="button"
                onClick={() => onInsert({ ...asset.element_data, src: asset.preview_url, type: "image" }, asset.prompt)}
                className="group flex flex-col items-center gap-1 rounded-xl border bg-background/60 p-1.5 text-left transition hover:border-accent"
                title={asset.prompt}
              >
                <div className="grid aspect-square w-full place-items-center overflow-hidden rounded-lg bg-secondary/50 p-1">
                  <img src={asset.preview_url} alt={asset.prompt} className="max-h-full max-w-full object-contain transition group-hover:scale-105" loading="lazy" />
                </div>
                <span className="w-full truncate text-[11px] text-muted-foreground">{asset.prompt}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="mt-2 border-t pt-2">
        <Button
          type="button"
          size="sm"
          className="w-full gap-1.5 text-xs"
          disabled={!query.trim() || disabled || generate.isPending}
          onClick={() => generate.mutate(query.trim())}
        >
          {generate.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />}
          Générer avec l&apos;IA
        </Button>
      </div>
    </aside>
  );
}