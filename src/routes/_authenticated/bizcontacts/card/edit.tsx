import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Avatar, Icon, KitInput, PrimaryButton, Screen, Svg } from "@/bizcontacts/components/kit";
import { supabase } from "@/integrations/supabase/client";
import { biz } from "@/bizcontacts/lib/db";
import { fileToDataUrl } from "@/bizcontacts/lib/image";
import { profileQuery } from "@/bizcontacts/lib/queries";

export const Route = createFileRoute("/_authenticated/bizcontacts/card/edit")({
  head: () => ({
    meta: [
      { title: "Modifier ma carte — Biz Contacts" },
      { name: "description", content: "Mettez à jour vos coordonnées professionnelles partagées par QR code." },
      { property: "og:title", content: "Modifier ma carte — Biz Contacts" },
      { property: "og:description", content: "Mettez à jour vos coordonnées professionnelles partagées par QR code." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(profileQuery),
  component: EditCardPage,
});

function EditCardPage() {
  const { data: profile } = useSuspenseQuery(profileQuery);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [d, setD] = useState({
    full_name: profile?.full_name ?? "",
    title: profile?.title ?? "",
    company: profile?.company ?? "",
    email: profile?.email ?? "",
    phone: profile?.phone ?? "",
    website: profile?.website ?? "",
    location: profile?.location ?? "",
    linkedin: profile?.linkedin ?? "",
    avatar_url: profile?.avatar_url ?? null as string | null,
  });
  const set = <K extends keyof typeof d>(k: K, v: (typeof d)[K]) => setD((p) => ({ ...p, [k]: v }));

  async function pickPhoto(f?: File) {
    if (!f) return;
    try {
      set("avatar_url", await fileToDataUrl(f, 256, 0.8));
    } catch {
      toast.error("Photo illisible.");
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!d.full_name.trim()) { toast.error("Indiquez votre nom complet."); return; }
    setBusy(true);
    const { data: sess } = await supabase.auth.getSession();
    const id = sess.session?.user.id;
    if (!id) {
      setBusy(false);
      toast.error("Session expirée.");
      return;
    }
    const { error } = await biz(supabase).from("biz_profiles").upsert({ id, ...d, updated_at: new Date().toISOString() });
    setBusy(false);
    if (error) { toast.error("Enregistrement impossible."); return; }
    toast.success("Carte mise à jour.");
    await qc.invalidateQueries({ queryKey: ["biz-profile"] });
    navigate({ to: "/bizcontacts/card" });
  }

  return (
    <Screen tabs={false}>
      <Link to="/bizcontacts/card" className="inline-flex items-center gap-1 text-[15px] text-biz-cream">
        <Svg d={Icon.back} /> Ma Carte
      </Link>
      <h1 className="mt-4 mb-6 font-biz-display text-[28px] text-biz-cream">Modifier ma carte</h1>

      <form onSubmit={submit} className="space-y-4">
        <div className="flex items-center gap-4 pb-2">
          <button type="button" onClick={() => fileRef.current?.click()} className="relative" aria-label="Choisir une photo">
            <Avatar name={d.full_name || "Vous"} src={d.avatar_url} size={72} />
            <span className="absolute -bottom-1 -right-1 h-7 w-7 rounded-full bg-biz-raised border border-biz-line text-biz-gold flex items-center justify-center">
              <Svg d={Icon.camera} size={14} />
            </span>
          </button>
          <div className="text-[13px] text-biz-mute">
            Photo de profil
            {d.avatar_url && (
              <button type="button" onClick={() => set("avatar_url", null)} className="block text-biz-gold mt-1">
                Retirer
              </button>
            )}
          </div>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => pickPhoto(e.target.files?.[0])} />
        </div>

        <KitInput label="Nom complet" value={d.full_name} onChange={(e) => set("full_name", e.target.value)} required />
        <div className="grid gap-3 sm:grid-cols-2">
          <KitInput label="Poste" value={d.title} onChange={(e) => set("title", e.target.value)} />
          <KitInput label="Entreprise" value={d.company} onChange={(e) => set("company", e.target.value)} />
          <KitInput label="Téléphone" type="tel" value={d.phone} onChange={(e) => set("phone", e.target.value)} placeholder="+33 6 12 34 56 78" />
          <KitInput label="Email" type="email" value={d.email} onChange={(e) => set("email", e.target.value)} />
          <KitInput label="Site web" value={d.website} onChange={(e) => set("website", e.target.value)} placeholder="entreprise.fr" />
          <KitInput label="LinkedIn" value={d.linkedin} onChange={(e) => set("linkedin", e.target.value)} placeholder="linkedin.com/in/…" />
        </div>
        <KitInput label="Localisation" value={d.location} onChange={(e) => set("location", e.target.value)} placeholder="Paris, France" />

        <PrimaryButton type="submit" disabled={busy} className="w-full mt-2">
          {busy ? "Enregistrement…" : "Enregistrer ma carte"}
        </PrimaryButton>
      </form>
    </Screen>
  );
}