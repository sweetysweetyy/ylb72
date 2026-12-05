import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Avatar, Icon, PrimaryButton, Svg } from "@/bizcontacts/components/kit";
import { supabase } from "@/integrations/supabase/client";
import { useBizBodyTheme } from "@/bizcontacts/lib/theme";
import { roleLine } from "@/bizcontacts/lib/contacts";
import { downloadVCard, linkedinUrl } from "@/bizcontacts/lib/vcard";

type SharedCard = {
  kind: "profile" | "contact";
  full_name: string;
  first_name?: string;
  last_name?: string;
  title: string;
  company: string;
  email: string;
  phone: string;
  website: string;
  location: string;
  linkedin: string;
  avatar_url: string | null;
};

export const Route = createFileRoute("/bizcontacts-share/$token")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Carte partagée — Biz Contacts" },
      { name: "description", content: "Enregistrez instantanément cette fiche professionnelle au format vCard." },
      { property: "og:title", content: "Carte partagée — Biz Contacts" },
      { property: "og:description", content: "Enregistrez instantanément cette fiche professionnelle au format vCard." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SharedCardPage,
});

function SharedCardPage() {
  useBizBodyTheme();
  const { token } = Route.useParams();
  const [card, setCard] = useState<SharedCard | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    supabase
      .rpc("biz_get_shared_card", { _token: token })
      .then(({ data }) => {
        if (!alive) return;
        setCard(data && typeof data === "object" && !Array.isArray(data) ? (data as unknown as SharedCard) : null);
        setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [token]);

  return (
    <div className="min-h-dvh bg-biz-ink flex items-center justify-center px-5 py-10">
      <div className="w-full max-w-[420px]">
        {loading ? (
          <div className="rounded-[22px] bg-biz-panel border border-biz-line p-8 text-center text-[14px] text-biz-mute">Chargement de la carte…</div>
        ) : !card ? (
          <div className="rounded-[22px] bg-biz-panel border border-biz-line p-8 text-center">
            <p className="font-biz-display text-[24px] text-biz-cream">Carte introuvable</p>
            <p className="mt-2 text-[14px] text-biz-mute">Ce lien de partage est invalide ou a été désactivé.</p>
          </div>
        ) : (
          <div className="rounded-[22px] biz-tex border border-biz-gold/30 p-6">
            <p className="text-[11px] tracking-[0.3em] uppercase text-biz-gold">{card.company || "Biz Contacts"}</p>
            <div className="mt-5 flex items-center gap-4">
              <Avatar name={card.full_name} src={card.avatar_url} size={68} />
              <div className="min-w-0">
                <h1 className="font-biz-display text-[28px] leading-tight text-biz-cream">{card.full_name}</h1>
                <p className="mt-1 text-[14px] text-biz-mute">{roleLine(card.title, card.location, " · ")}</p>
              </div>
            </div>

            <div className="mt-6 space-y-2.5 text-[14px]">
              {card.phone && (
                <a href={`tel:${card.phone}`} className="flex items-center gap-3 rounded-[14px] bg-biz-panel/80 border border-biz-line px-4 py-3 text-biz-cream">
                  <Svg d={Icon.phone} size={16} className="text-biz-gold shrink-0" /> {card.phone}
                </a>
              )}
              {card.email && (
                <a href={`mailto:${card.email}`} className="flex items-center gap-3 rounded-[14px] bg-biz-panel/80 border border-biz-line px-4 py-3 text-biz-cream truncate">
                  <Svg d={Icon.mail} size={16} className="text-biz-gold shrink-0" /> <span className="truncate">{card.email}</span>
                </a>
              )}
              {card.website && (
                <a href={card.website.startsWith("http") ? card.website : `https://${card.website}`} target="_blank" rel="noreferrer" className="block rounded-[14px] bg-biz-panel/80 border border-biz-line px-4 py-3 text-biz-cream truncate">
                  {card.website}
                </a>
              )}
              {card.linkedin && (
                <a href={linkedinUrl(card.linkedin)} target="_blank" rel="noreferrer" className="block rounded-[14px] bg-biz-panel/80 border border-biz-line px-4 py-3 text-biz-gold truncate">
                  LinkedIn
                </a>
              )}
            </div>

            <PrimaryButton type="button" onClick={() => downloadVCard(card)} className="w-full mt-6">
              Ajouter aux contacts (.vcf)
            </PrimaryButton>
          </div>
        )}
      </div>
    </div>
  );
}