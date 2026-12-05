import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/guny/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { campaignEmailQuery, profileQuery } from "@/guny/lib/queries";
import { normalizeDesign, renderEmailHtml, type EmailDesign } from "@/guny/lib/email-design";
import { canEditEmail } from "@/guny/lib/campaign-emails";
import { DesignStep, TextsStep } from "@/guny/components/studio/EmailDesigner";
import { CampaignEditor } from "@/guny/components/studio/CampaignEditor";
import { gy } from "@/guny/lib/db";

export const Route = createFileRoute("/_authenticated/guny/email/$id")({
  head: () => ({ meta: [{ title: "Email de campagne — Mailcraft" }, { name: "description", content: "Concevez et envoyez un email de campagne." }, { property: "og:title", content: "Email de campagne — Mailcraft" }, { property: "og:description", content: "Concevez et envoyez un email de campagne." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  loader: async ({ context, params }) => {
    const [r] = await Promise.all([context.queryClient.ensureQueryData(campaignEmailQuery(params.id)), context.queryClient.ensureQueryData(profileQuery)]);
    if (!r) throw notFound();
  },
  notFoundComponent: () => <div className="p-10 text-center">Email introuvable. <Link to="/guny/dashboard" className="underline">Retour</Link></div>,
  errorComponent: () => <div className="p-10 text-center">L’email n'a pas pu être chargé. <Link to="/guny/dashboard" className="underline">Retour</Link></div>,
  component: () => { const { id } = Route.useParams(); return <EmailPage key={id} />; },
});

type Step = "design" | "texts" | "send";

function EmailPage() {
  const { id } = Route.useParams();
  const { data } = useSuspenseQuery(campaignEmailQuery(id));
  const qc = useQueryClient();
  const editable = data ? canEditEmail(data.email.status) : false;
  const [design, setDesign] = useState<EmailDesign>(normalizeDesign(data?.email.design));
  const [step, setStep] = useState<Step>(editable ? "design" : "send");
  const first = useRef(true);

  useEffect(() => {
    if (first.current || !editable) { first.current = false; return; }
    const h = setTimeout(async () => {
      const { error } = await gy(supabase).from("guny_campaign_emails").update({ design: JSON.parse(JSON.stringify(design)), html: renderEmailHtml(design) }).eq("id", id).eq("status", "draft");
      if (error) toast.error("Sauvegarde impossible");
    }, 600);
    return () => clearTimeout(h);
  }, [design, id, editable]);

  if (!data) return null;
  const { email, campaign } = data;
  const steps: { k: Step; l: string }[] = [{ k: "design", l: "Design" }, { k: "texts", l: "Textes" }, { k: "send", l: "Envoi" }];
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto grid max-w-7xl grid-cols-[auto_minmax(0,1fr)] items-center gap-3 px-4 py-3 md:grid-cols-[auto_minmax(0,1fr)_auto]">
          <Button variant="ghost" size="icon" asChild><Link to="/guny/campaign/$id" params={{ id: campaign.id }} aria-label="Retour à la campagne"><ArrowLeft className="size-4" /></Link></Button>
          <div className="min-w-0"><div className="truncate text-xs text-muted-foreground">{campaign.name}</div><div className="truncate font-medium">{email.name}</div></div>
          <nav className="col-span-2 flex gap-1 rounded-full bg-muted p-1 md:col-span-1">
            {steps.map((s, i) => (
              <button key={s.k} onClick={() => (editable || s.k === "send") && (s.k === "design" || design.blocks.length > 0) && setStep(s.k)}
                className={`flex-1 rounded-full px-4 py-1.5 text-sm ${step === s.k ? "bg-card shadow-sm font-medium" : "text-muted-foreground"}`}>{i + 1}. {s.l}</button>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6">
        {step === "design" && <DesignStep target={{ emailId: id }} design={design} setDesign={setDesign} next={() => setStep("texts")} />}
        {step === "texts" && <TextsStep target={{ emailId: id }} design={design} setDesign={setDesign} next={() => { void qc.invalidateQueries({ queryKey: ["campaign-email", id] }); setStep("send"); }} finishLabel="Valider → Préparer l’envoi" />}
        {step === "send" && <CampaignEditor baseHtml={renderEmailHtml(design)} campaign={campaign} email={email} />}
      </main>
    </div>
  );
}
