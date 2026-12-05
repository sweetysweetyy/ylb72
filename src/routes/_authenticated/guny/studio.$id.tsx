import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/guny/components/ui/button";
import { Input } from "@/guny/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { templateQuery } from "@/guny/lib/queries";
import { normalizeDesign, renderEmailHtml, type EmailDesign } from "@/guny/lib/email-design";
import { DesignStep, TextsStep } from "@/guny/components/studio/EmailDesigner";
import { gy } from "@/guny/lib/db";

export const Route = createFileRoute("/_authenticated/guny/studio/$id")({
  head: () => ({ meta: [{ title: "Studio Template — Mailcraft" }, { name: "description", content: "Créez un modèle d'email réutilisable avec l'IA." }, { property: "og:title", content: "Studio Template — Mailcraft" }, { property: "og:description", content: "Créez un modèle d'email réutilisable avec l'IA." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  loader: async ({ context, params }) => {
    const t = await context.queryClient.ensureQueryData(templateQuery(params.id));
    if (!t) throw notFound();
  },
  notFoundComponent: () => <div className="p-10 text-center">Modèle introuvable. <Link to="/guny/dashboard" className="underline">Retour</Link></div>,
  errorComponent: () => <div className="p-10 text-center">Le modèle n'a pas pu être chargé. <Link to="/guny/dashboard" className="underline">Retour</Link></div>,
  component: () => {
    const { id } = Route.useParams();
    return <Studio key={id} />;
  },
});

type Step = "design" | "texts";

function Studio() {
  const { id } = Route.useParams();
  const { data: t } = useSuspenseQuery(templateQuery(id));
  const qc = useQueryClient();
  const [name, setName] = useState(t?.name ?? "");
  const [design, setDesign] = useState<EmailDesign>(normalizeDesign(t?.design));
  const [step, setStep] = useState<Step>(t?.step === "texts" ? "texts" : "design");
  const first = useRef(true);

  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const h = setTimeout(async () => {
      const { error } = await gy(supabase).from("guny_templates").update({ name, design: JSON.parse(JSON.stringify(design)), html: renderEmailHtml(design), step, updated_at: new Date().toISOString() }).eq("id", id);
      if (error) toast.error("Sauvegarde impossible"); else qc.invalidateQueries({ queryKey: ["templates"] });
    }, 600);
    return () => clearTimeout(h);
  }, [name, design, step, id, qc]);

  async function saveTemplate() {
    const { error } = await gy(supabase).from("guny_templates").update({ name, design: JSON.parse(JSON.stringify(design)), html: renderEmailHtml(design), step, validated: true, updated_at: new Date().toISOString() }).eq("id", id);
    if (error) return void toast.error("Enregistrement impossible");
    await qc.invalidateQueries({ queryKey: ["templates"] });
    await qc.invalidateQueries({ queryKey: ["template", id] });
    toast.success("Modèle enregistré dans le Studio. Vous pourrez l’ajouter à vos campagnes.");
  }

  const steps: { k: Step; l: string }[] = [{ k: "design", l: "Design" }, { k: "texts", l: "Textes" }];
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto grid max-w-7xl grid-cols-[auto_minmax(0,1fr)] items-center gap-3 px-4 py-3 md:grid-cols-[auto_minmax(0,1fr)_auto]">
          <Button variant="ghost" size="icon" asChild><Link to="/guny/dashboard" aria-label="Retour"><ArrowLeft className="size-4" /></Link></Button>
          <Input value={name} onChange={(e) => setName(e.target.value.slice(0, 120))} className="max-w-xs border-transparent bg-transparent font-medium" aria-label="Nom du modèle" />
          <nav className="col-span-2 flex gap-1 rounded-full bg-muted p-1 md:col-span-1">
            {steps.map((s, i) => (
              <button key={s.k} onClick={() => (s.k === "design" || design.blocks.length > 0) && setStep(s.k)}
                className={`flex-1 rounded-full px-4 py-1.5 text-sm ${step === s.k ? "bg-card shadow-sm font-medium" : "text-muted-foreground"}`}>{i + 1}. {s.l}</button>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6">
        {step === "design" && <DesignStep target={{ templateId: id }} design={design} setDesign={setDesign} next={() => setStep("texts")} />}
        {step === "texts" && <TextsStep target={{ templateId: id }} design={design} setDesign={setDesign} next={() => void saveTemplate()} finishLabel="Enregistrer comme modèle" />}
      </main>
    </div>
  );
}
