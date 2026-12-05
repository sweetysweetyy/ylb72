import { yx } from "@/yxel/lib/db";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Loader2, LogOut, Plus, Sparkles, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { designsQuery } from "@/yxel/lib/designs";
import { FORMATS } from "@/yxel/lib/design-types";
import { Logo } from "@/yxel/components/Logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DesignThumb } from "@/yxel/components/editor/DesignCanvas";

export const Route = createFileRoute("/_authenticated/yxel/dashboard")({
  head: () => ({
    meta: [
      { title: "Atelier — Forma" },
      { name: "description", content: "Choisissez un format et commencez un nouveau design." },
      { property: "og:title", content: "Atelier — Forma" },
      { property: "og:description", content: "Choisissez un format et commencez un nouveau design." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(designsQuery()),
  component: Dashboard,
});

function Dashboard() {
  const { user } = Route.useRouteContext();
  const { data: designs } = useSuspenseQuery(designsQuery());
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiFormat, setAiFormat] = useState("ig-post");
  const [w, setW] = useState("1080");
  const [h, setH] = useState("1080");

  const create = useMutation({
    mutationFn: async (f: { width: number; height: number; label: string; prompt?: string }) => {
      const { data, error } = await yx(supabase)
        .from("yx_designs")
        .insert({ user_id: user.id, width: f.width, height: f.height, format_label: f.label, name: f.label })
        .select("id")
        .single();
      if (error) throw error;
      return data.id;
    },
    onSuccess: (id, input) => {
      if (input.prompt) sessionStorage.setItem(`design-prompt:${id}`, input.prompt);
      queryClient.invalidateQueries({ queryKey: ["yx_designs"] });
      navigate({ to: "/yxel/design/$id", params: { id } });
    },
    onError: () => toast.error("Impossible de créer le design. Réessayez."),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await yx(supabase).from("yx_designs").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["yx_designs"] }),
  });

  function custom(e: FormEvent) {
    e.preventDefault();
    const width = Math.round(Number(w));
    const height = Math.round(Number(h));
    if (!(width >= 16 && width <= 10000 && height >= 16 && height <= 10000)) {
      toast.error("Dimensions entre 16 et 10 000 px.");
      return;
    }
    create.mutate({ width, height, label: `Personnalisé ${width}×${height}` });
  }

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
        <Logo />
        <div className="flex items-center gap-3">
          <span className="hidden text-sm text-muted-foreground sm:inline">{user.email}</span>
          <Button variant="ghost" size="icon" onClick={signOut} aria-label="Se déconnecter">
            <LogOut className="size-4" />
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 pb-20 sm:px-8">
        <h1 className="mt-6 font-display text-5xl tracking-tight sm:text-6xl">Que créons-nous aujourd'hui ?</h1>
        <p className="mt-2 text-muted-foreground">Choisissez un format ou définissez vos dimensions.</p>

        <form className="mt-8 flex flex-col gap-3 border-y py-5 sm:flex-row sm:items-end" onSubmit={(e) => {
          e.preventDefault();
          const format = FORMATS.find((f) => f.id === aiFormat);
          if (format && aiPrompt.trim() && !create.isPending) create.mutate({ width: format.width, height: format.height, label: format.label, prompt: aiPrompt.trim() });
        }}>
          <div className="min-w-0 flex-1 space-y-2">
            <label htmlFor="design-idea" className="text-sm font-medium">Créer avec l’IA</label>
            <textarea id="design-idea" value={aiPrompt} onChange={(e) => setAiPrompt(e.target.value)} maxLength={4000} disabled={create.isPending} placeholder="Une affiche de concert de jazz, bleu nuit et or…" className="min-h-20 w-full resize-y rounded-md border bg-background px-3 py-2 text-sm outline-hidden focus:border-accent" />
          </div>
          <div className="flex flex-wrap items-end gap-3 sm:pb-1">
            <div className="min-w-0 flex-1 space-y-2">
              <label htmlFor="ai-format" className="text-xs text-muted-foreground">Format</label>
              <select id="ai-format" value={aiFormat} onChange={(e) => setAiFormat(e.target.value)} disabled={create.isPending} className="h-10 w-full rounded-md border bg-background px-2 text-sm sm:w-44">
                {FORMATS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
              </select>
            </div>
            <Button type="submit" className="h-10" disabled={!aiPrompt.trim() || create.isPending}>{create.isPending ? <Loader2 className="animate-spin" /> : <Sparkles />}Créer</Button>
          </div>
        </form>

        <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {FORMATS.map((f) => {
            const s = Math.min(64 / f.width, 64 / f.height);
            return (
              <button
                key={f.id}
                type="button"
                disabled={create.isPending}
                onClick={() => create.mutate({ width: f.width, height: f.height, label: f.label })}
                className="group flex flex-col items-start gap-4 rounded-2xl border bg-card p-4 text-left transition-all hover:-translate-y-0.5 hover:border-accent hover:shadow-island disabled:opacity-60"
              >
                <div className="grid h-16 w-full place-items-center">
                  <div
                    className="rounded-[4px] border-2 border-foreground/15 bg-accent-soft transition-colors group-hover:border-accent"
                    style={{ width: f.width * s, height: f.height * s }}
                  />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{f.label}</p>
                  <p className="text-xs text-muted-foreground">
                    {f.width} × {f.height}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        <form onSubmit={custom} className="mt-4 flex flex-wrap items-end gap-3 rounded-2xl border border-dashed bg-card/60 p-4">
          <div className="space-y-1">
            <label htmlFor="cw" className="text-xs text-muted-foreground">Largeur (px)</label>
            <Input id="cw" inputMode="numeric" value={w} onChange={(e) => setW(e.target.value)} className="h-10 w-28" />
          </div>
          <span className="pb-2 text-muted-foreground">×</span>
          <div className="space-y-1">
            <label htmlFor="ch" className="text-xs text-muted-foreground">Hauteur (px)</label>
            <Input id="ch" inputMode="numeric" value={h} onChange={(e) => setH(e.target.value)} className="h-10 w-28" />
          </div>
          <Button type="submit" disabled={create.isPending} className="h-10">
            <Plus className="size-4" /> Dimensions personnalisées
          </Button>
        </form>

        <section className="mt-14">
          <h2 className="text-lg font-semibold">Mes designs</h2>
          {designs.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">Aucun design pour l'instant. Choisissez un format ci-dessus.</p>
          ) : (
            <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {designs.map((d) => (
                <div key={d.id} className="group relative rounded-2xl border bg-card p-3 transition-shadow hover:shadow-island">
                  <Link to="/yxel/design/$id" params={{ id: d.id }} className="block">
                    <div className="grid h-40 place-items-center rounded-xl bg-canvas-bg">
                      <DesignThumb box={136} width={d.width} height={d.height} background={d.background} elements={d.elements} />
                    </div>
                    <p className="mt-3 truncate text-sm font-medium">{d.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {d.width} × {d.height}
                    </p>
                  </Link>
                  <button
                    type="button"
                    aria-label={`Supprimer ${d.name}`}
                    onClick={() => remove.mutate(d.id)}
                    className="absolute right-5 top-5 grid size-8 place-items-center rounded-lg bg-card/90 text-muted-foreground opacity-100 shadow-island transition-opacity hover:text-destructive sm:opacity-0 sm:group-hover:opacity-100"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
