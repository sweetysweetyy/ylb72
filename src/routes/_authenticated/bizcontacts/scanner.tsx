import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { ContactForm, emptyDraft, type ContactDraft } from "@/bizcontacts/components/contact-form";
import { Icon, PrimaryButton, Screen, SecondaryButton, Svg } from "@/bizcontacts/components/kit";
import { supabase } from "@/integrations/supabase/client";
import { biz } from "@/bizcontacts/lib/db";
import { scanBusinessCard } from "@/bizcontacts/lib/ai.functions";
import { fileToDataUrl } from "@/bizcontacts/lib/image";

export const Route = createFileRoute("/_authenticated/bizcontacts/scanner")({
  head: () => ({
    meta: [
      { title: "Scanner IA — Biz Contacts" },
      { name: "description", content: "Photographiez une carte de visite pour extraire automatiquement ses coordonnées." },
      { property: "og:title", content: "Scanner IA — Biz Contacts" },
      { property: "og:description", content: "Photographiez une carte de visite pour extraire automatiquement ses coordonnées." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ScannerPage,
});

function ScannerPage() {
  const scan = useServerFn(scanBusinessCard);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [draft, setDraft] = useState<ContactDraft | null>(null);

  async function handleFile(file?: File) {
    if (!file) return;
    setScanning(true);
    setDraft(null);
    try {
      const dataUrl = await fileToDataUrl(file, 1600, 0.85);
      setPreview(dataUrl);
      const res = await scan({ data: { image: dataUrl } });
      setDraft({ ...emptyDraft, ...res });
      toast.success("Coordonnées extraites. Vérifiez avant d'enregistrer.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Lecture de la carte impossible.");
      setDraft(emptyDraft);
    } finally {
      setScanning(false);
    }
  }

  return (
    <Screen>
      <p className="text-[10px] tracking-[0.3em] uppercase text-biz-gold font-biz-mono">Scanner IA</p>
      <h1 className="mt-1 font-biz-display text-[28px] leading-tight text-biz-cream">Carte de visite</h1>
      <p className="mt-1 text-[14px] text-biz-mute">Prenez une photo ou importez une image : l'IA remplit la fiche contact.</p>

      <div className={draft ? "mt-5 lg:grid lg:grid-cols-[360px_minmax(0,1fr)] lg:gap-6 lg:items-start" : "mt-5 max-w-[640px]"}>
        <div className="rounded-[22px] biz-tex border border-biz-gold/25 p-5 lg:sticky lg:top-8">
          {preview && <img src={preview} alt="Carte scannée" className="mb-4 max-h-56 w-full rounded-[14px] object-cover border border-biz-line" />}
          {scanning ? (
            <div className="py-10 flex flex-col items-center gap-3">
              <div className="flex items-end gap-[4px] h-9">
                {[3, 5, 7, 5, 3].map((h, i) => (
                  <i key={i} className="w-[5px] rounded-full bg-biz-gold animate-pulse" style={{ height: h * 4, animationDelay: `${i * 120}ms` }} />
                ))}
              </div>
              <p className="text-[13px] text-biz-mute">Analyse de la carte en cours…</p>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2.5">
              <PrimaryButton type="button" onClick={() => cameraRef.current?.click()} className="flex-1">
                <Svg d={Icon.camera} size={17} /> Photographier
              </PrimaryButton>
              <SecondaryButton type="button" onClick={() => galleryRef.current?.click()} className="flex-1 h-12">
                Importer une photo
              </SecondaryButton>
            </div>
          )}
          <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => handleFile(e.target.files?.[0])} />
          <input ref={galleryRef} type="file" accept="image/*" hidden onChange={(e) => handleFile(e.target.files?.[0])} />
        </div>

        {draft && (
          <section className="mt-6 lg:mt-0">
            <ContactForm
              key={preview ?? "manual"}
              initial={draft}
              submitLabel="Enregistrer le contact"
              onSubmit={async (d) => {
                const { error } = await biz(supabase).from("biz_contacts").insert(d);
                if (error) {
                  toast.error("Enregistrement impossible.");
                  return;
                }
                toast.success("Contact ajouté.");
                qc.invalidateQueries({ queryKey: ["biz-contacts"] });
                navigate({ to: "/bizcontacts/dashboard" });
              }}
            />
          </section>
        )}
      </div>
    </Screen>
  );
}