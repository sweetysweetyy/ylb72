import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Avatar, Icon, PrimaryButton, QrCode, RoundButton, Screen, SecondaryButton, SectionTitle, Svg } from "@/bizcontacts/components/kit";
import { supabase } from "@/integrations/supabase/client";
import { biz } from "@/bizcontacts/lib/db";
import { roleLine } from "@/bizcontacts/lib/contacts";
import { profileQuery } from "@/bizcontacts/lib/queries";
import { cn } from "@/lib/utils";
import { buildVCard, downloadVCard, linkedinUrl } from "@/bizcontacts/lib/vcard";

export const Route = createFileRoute("/_authenticated/bizcontacts/card/")({
  head: () => ({
    meta: [
      { title: "Ma Carte — Biz Contacts" },
      { name: "description", content: "Partagez instantanément votre carte professionnelle par QR code ou vCard." },
      { property: "og:title", content: "Ma Carte — Biz Contacts" },
      { property: "og:description", content: "Partagez instantanément votre carte professionnelle par QR code ou vCard." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(profileQuery),
  component: MyCardPage,
});

function MyCardPage() {
  const { data: profile } = useSuspenseQuery(profileQuery);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [toggling, setToggling] = useState(false);
  const [qrMode, setQrMode] = useState<"vcard" | "web">("vcard");

  const name = profile?.full_name || "Votre nom";
  const shareUrl = profile && typeof window !== "undefined" ? `${window.location.origin}/bizcontacts-share/${profile.share_token}` : "";
  const vcardPayload = useMemo(() => (profile ? buildVCard(profile) : ""), [profile]);
  const activeQrValue = qrMode === "vcard" ? vcardPayload : profile?.share_enabled ? shareUrl : "";

  async function copyLink() {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success("Lien copié.");
    } catch {
      toast.error("Copie impossible.");
    }
  }

  async function toggleShare() {
    if (!profile || toggling) return;
    setToggling(true);
    const next = !profile.share_enabled;
    const { error } = await biz(supabase).from("biz_profiles").update({ share_enabled: next }).eq("id", profile.id);
    setToggling(false);
    if (error) { toast.error("Mise à jour impossible."); return; }
    toast.success(next ? "Partage activé." : "Partage désactivé.");
    qc.invalidateQueries({ queryKey: ["biz-profile"] });
  }

  async function signOut() {
    await supabase.auth.signOut();
    navigate({ to: "/auth" });
  }

  return (
    <Screen>
      <div className="flex items-center justify-between">
        <div>
          <p className="text-[10px] tracking-[0.3em] uppercase text-biz-gold font-biz-mono">Ma Carte Pro</p>
          <h1 className="mt-1 font-biz-display text-[28px] leading-tight text-biz-cream">Partage instantané</h1>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/bizcontacts/card/edit" aria-label="Modifier ma carte" title="Modifier ma carte" className="h-11 w-11 rounded-full border border-biz-line bg-biz-panel text-biz-cream flex items-center justify-center hover:border-biz-gold/40 active:scale-95 transition">
            <Svg d={Icon.edit} size={17} />
          </Link>
          <RoundButton label="Se déconnecter" onClick={signOut}>
            <Svg d={Icon.logout} size={17} />
          </RoundButton>
        </div>
      </div>

      <div className="mt-5 lg:grid lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-6 lg:items-start">
        <section className="rounded-[22px] biz-tex border border-biz-gold/30 p-6">
          <div className="flex items-center gap-4">
            <Avatar name={name} src={profile?.avatar_url ?? null} size={64} {...(profile?.share_enabled ? { dot: "gold" as const } : {})} />
            <div className="min-w-0">
              <p className="text-[11px] tracking-[0.25em] uppercase text-biz-gold truncate">{profile?.company || "Entreprise"}</p>
              <h2 className="mt-1 font-biz-display text-[26px] leading-tight text-biz-cream truncate">{name}</h2>
              <p className="text-[13px] text-biz-mute truncate">{roleLine(profile?.title ?? "", profile?.location ?? "", " · ") || "Complétez votre profil"}</p>
            </div>
          </div>

          <div className="mt-5 rounded-full bg-biz-raised border border-biz-line p-1 grid grid-cols-2" role="tablist" aria-label="Mode du QR code">
            {([
              ["vcard", "Ajout direct"],
              ["web", "Page web"],
            ] as const).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                role="tab"
                aria-selected={qrMode === mode}
                onClick={() => setQrMode(mode)}
                className={cn(
                  "h-9 rounded-full text-[12px] text-biz-mute cursor-pointer transition-colors",
                  qrMode === mode ? "bg-biz-paper/10 text-biz-gold font-medium" : "hover:text-biz-cream",
                )}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="mt-5 flex flex-col items-center">
            {activeQrValue ? (
              <div className="rounded-[20px] bg-biz-cream p-4 w-[212px] h-[212px] lg:w-[236px] lg:h-[236px]">
                <QrCode value={activeQrValue} level={qrMode === "vcard" ? "L" : "M"} className="h-full w-full" />
              </div>
            ) : (
              <div className="rounded-[20px] bg-biz-panel/80 border border-biz-line p-6 w-[212px] h-[212px] lg:w-[236px] lg:h-[236px] flex items-center justify-center text-center text-[13px] text-biz-mute">
                {qrMode === "web" ? "Partage web désactivé" : "Complétez votre profil"}
              </div>
            )}
            <p className="mt-3 text-[12px] text-biz-mute text-center max-w-[300px]">
              {qrMode === "vcard"
                ? "Ajout direct au répertoire iOS et Android dès le scan, même hors-ligne."
                : "Faites scanner ce code : ouvre votre carte web en ligne sans compte requis."}
            </p>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-2.5">
            <PrimaryButton type="button" onClick={copyLink} disabled={!shareUrl || !profile?.share_enabled}>
              Copier le lien
            </PrimaryButton>
            <SecondaryButton type="button" onClick={() => profile && downloadVCard(profile)} disabled={!profile}>
              Exporter .vcf
            </SecondaryButton>
          </div>
        </section>

        <section className="mt-6 lg:mt-0 rounded-[18px] bg-biz-panel border border-biz-line p-4 lg:p-6 space-y-3">
          <SectionTitle meta={profile?.share_enabled ? "Actif" : "En pause"}>Coordonnées partagées</SectionTitle>
          <div className="space-y-2 text-[14px]">
            {profile?.phone && <p className="text-biz-cream">{profile.phone}</p>}
            {profile?.email && <p className="text-biz-cream">{profile.email}</p>}
            {profile?.website && <p className="text-biz-mute">{profile.website}</p>}
            {profile?.linkedin && (
              <a href={linkedinUrl(profile.linkedin)} target="_blank" rel="noreferrer" className="block text-biz-gold truncate hover:underline">
                {profile.linkedin}
              </a>
            )}
            {!profile?.phone && !profile?.email && <p className="text-biz-mute text-[13px]">Ajoutez vos coordonnées pour enrichir votre carte.</p>}
          </div>
          <div className="pt-2 border-t border-biz-line flex items-center justify-between gap-3">
            <span className="text-[13px] text-biz-mute">Lien public web actif</span>
            <button
              type="button"
              onClick={toggleShare}
              disabled={toggling}
              className="h-9 px-3.5 rounded-full border border-biz-line bg-biz-raised text-[12px] text-biz-cream cursor-pointer hover:border-biz-gold/40 transition-colors"
            >
              {profile?.share_enabled ? "Désactiver" : "Activer"}
            </button>
          </div>
        </section>
      </div>
    </Screen>
  );
}