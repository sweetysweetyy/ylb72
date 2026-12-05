import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, CheckCircle2, Loader2, PenLine } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { rewriteCopy } from "@/yxel/lib/design-ai.functions";
import { backgroundBehind, contrastLevel, contrastRatio, parseColor } from "@/yxel/lib/contrast";
import type { DesignDoc, DesignElement } from "@/yxel/lib/design-types";
import type { AIModelId } from "@/yxel/lib/ai-models";

const FRAMEWORKS = [
  { id: "aida", label: "AIDA" },
  { id: "pas", label: "PAS" },
  { id: "hook", label: "Hook" },
  { id: "cta", label: "CTA" },
] as const;

export function ContrastBadge({ doc, el }: { doc: DesignDoc; el: DesignElement }) {
  const fg = parseColor(el.color ?? "#111111");
  const bg = backgroundBehind(doc, el);
  if (!fg || !bg) return null;
  const ratio = contrastRatio(fg, bg);
  const level = contrastLevel(ratio, el.fontSize ?? 32, el.fontWeight ?? 400);
  const bad = level === "Insuffisant";
  return (
    <span title={`Contraste WCAG ${ratio.toFixed(2)}:1 — ${level}`} className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-xs ${bad ? "bg-destructive/10 text-destructive" : "text-muted-foreground"}`}>
      {bad ? <AlertTriangle className="size-3.5" /> : <CheckCircle2 className="size-3.5" />}
      {ratio.toFixed(1)}:1 · {level}
    </span>
  );
}

export function CopywritingPopover({ doc, el, model, onApply }: { doc: DesignDoc; el: DesignElement; model: AIModelId; onApply: (text: string) => void }) {
  const [variants, setVariants] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const call = useServerFn(rewriteCopy);
  const ai = useMutation({
    mutationFn: (framework: (typeof FRAMEWORKS)[number]["id"]) => call({
      data: {
        text: el.text ?? "", framework, model,
        context: doc.elements.filter((e) => e.type === "text" && e.id !== el.id && e.text).map((e) => (e.text ?? "").slice(0, 500)).slice(0, 20),
      },
    }),
    onMutate: () => { setError(null); setVariants([]); },
    onSuccess: (res) => (res.ok ? setVariants(res.variants) : setError(res.message)),
    onError: () => setError("La génération a échoué. Réessayez."),
  });
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2 text-xs font-medium hover:bg-secondary">
          <PenLine className="size-3.5 text-accent" /> Copywriting IA
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-80 space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {FRAMEWORKS.map((f) => (
            <button key={f.id} type="button" disabled={ai.isPending || !el.text?.trim()} onClick={() => ai.mutate(f.id)} className="rounded-full border px-3 py-1 text-xs font-medium hover:bg-secondary disabled:opacity-50">{f.label}</button>
          ))}
        </div>
        {ai.isPending && <p className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="size-3.5 animate-spin" /> Rédaction en cours…</p>}
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        {variants.map((v, i) => (
          <button key={i} type="button" onClick={() => onApply(v)} className="block w-full whitespace-pre-wrap rounded-lg border p-2 text-left text-sm hover:border-accent hover:bg-secondary">{v}</button>
        ))}
        <div className="border-t pt-2"><ContrastBadge doc={doc} el={el} /></div>
      </PopoverContent>
    </Popover>
  );
}
