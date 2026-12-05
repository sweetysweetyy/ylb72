import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Avatar, Chip, Icon, KpiCapsule, QrCode, Screen, SecondaryButton, SectionTitle, StatusBadge, Svg } from "@/bizcontacts/components/kit";
import { MemoRecorder } from "@/bizcontacts/components/memo-recorder";
import { fullName, isoWeek, isUrgent, roleLine, startOfWeek, weeklyActivity, type Contact } from "@/bizcontacts/lib/contacts";
import { contactsQuery, profileQuery } from "@/bizcontacts/lib/queries";

export const Route = createFileRoute("/_authenticated/bizcontacts/dashboard")({
  head: () => ({
    meta: [
      { title: "Contacts — Biz Contacts" },
      { name: "description", content: "Vos rencontres récentes, votre carte et vos relances de la semaine." },
      { property: "og:title", content: "Contacts — Biz Contacts" },
      { property: "og:description", content: "Vos rencontres récentes, votre carte et vos relances de la semaine." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  loader: ({ context }) => Promise.all([context.queryClient.ensureQueryData(contactsQuery), context.queryClient.ensureQueryData(profileQuery)]),
  component: ContactsHome,
});

const FILTERS = [
  { id: "all", label: "Tous" },
  { id: "prospect", label: "Prospects" },
  { id: "lead", label: "Leads chauds" },
  { id: "partenaire", label: "Partenaires" },
  { id: "client", label: "Clients" },
  { id: "vip", label: "VIP" },
  { id: "urgent", label: "Relances" },
] as const;

function ContactsHome() {
  const { data } = useSuspenseQuery(contactsQuery);
  const { data: profile } = useSuspenseQuery(profileQuery);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");
  const [memo, setMemo] = useState(false);

  const now = new Date();
  const contacts = data.contacts;
  const weekStart = startOfWeek(now).getTime();
  const thisWeek = contacts.filter((c) => new Date(c.created_at).getTime() >= weekStart).length;
  const urgent = contacts.filter((c) => isUrgent(c, now)).length;
  const bars = weeklyActivity(contacts.map((c) => c.created_at), now);

  const list = useMemo(() => {
    const term = q.trim().toLowerCase();
    return contacts.filter((c) => {
      if (filter === "urgent" ? !isUrgent(c) : filter !== "all" && c.status !== filter) return false;
      if (!term) return true;
      return [c.first_name, c.last_name, c.company, c.title, c.email, c.phone, c.location].join(" ").toLowerCase().includes(term);
    });
  }, [contacts, q, filter]);

  const myName = profile?.full_name || "Votre nom";
  const shareUrl = profile ? `${typeof window !== "undefined" ? window.location.origin : ""}/bizcontacts-share/${profile.share_token}` : "";

  return (
    <Screen>
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-6 lg:items-start">
        <div className="lg:order-2">
          <KpiCapsule label={`Semaine ${isoWeek(now)}`} value={thisWeek} unit="contacts" bars={bars} right={urgent} rightLabel="relances urgentes" />
          <div className="hidden lg:block mt-5">
            <div className="flex gap-2">
              <label className="flex-1 h-12 rounded-full bg-biz-panel border border-biz-line flex items-center gap-2.5 px-4 focus-within:border-biz-gold/60 transition-colors">
                <Svg d={Icon.search} size={16} className="text-biz-mute" />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Rechercher un contact, une entreprise…"
                  className="flex-1 min-w-0 bg-transparent text-[14px] text-biz-cream placeholder:text-biz-mute outline-none"
                />
              </label>
              <Link to="/bizcontacts/contacts/new" aria-label="Nouveau contact" title="Nouveau contact" className="h-12 w-12 shrink-0 rounded-full bg-biz-signal text-biz-ink flex items-center justify-center hover:opacity-95 active:scale-95 transition">
                <Svg d={Icon.plus} size={18} stroke={2} />
              </Link>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {FILTERS.map((f) => (
                <Chip key={f.id} active={filter === f.id} onClick={() => setFilter(f.id)}>
                  {f.label}
                </Chip>
              ))}
            </div>
          </div>
        </div>

        {/* My business card */}
        <section className="mt-5 lg:mt-0 lg:order-1 rounded-[22px] biz-tex border border-biz-gold/30 p-5 pt-6 relative overflow-hidden">
          <div className="flex items-start justify-between">
            <p className="text-[11px] tracking-[0.3em] uppercase text-biz-gold truncate pr-3">{profile?.company || "Ma Carte Pro"}</p>
            <Link to="/bizcontacts/card" aria-label="Partager ma carte" className="text-biz-gold -mr-1 -mt-1 p-1">
              <Svg d={Icon.wave} size={20} />
            </Link>
          </div>
          <div className="mt-14 flex items-end justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-biz-display text-[26px] leading-tight text-biz-cream truncate">{myName}</h2>
              <p className="mt-1 text-[14px] text-biz-mute truncate">{profile?.title || "Complétez votre carte"}</p>
              <SecondaryButton type="button" onClick={() => setMemo(true)} className="mt-4 h-[44px] px-4 bg-transparent">
                <Svg d={Icon.mic} size={15} stroke={1.8} />
                Mémo vocal IA
              </SecondaryButton>
            </div>
            <Link to="/bizcontacts/card" aria-label="Afficher mon QR" className="shrink-0 rounded-[12px] bg-biz-cream p-2 h-[74px] w-[74px] hover:scale-[1.03] active:scale-95 transition">
              {shareUrl && <QrCode value={shareUrl} className="h-full w-full" />}
            </Link>
          </div>
        </section>
      </div>

      <div className="lg:hidden">
        <div className="mt-5 flex gap-2">
          <label className="flex-1 h-12 rounded-full bg-biz-panel border border-biz-line flex items-center gap-2.5 px-4 focus-within:border-biz-gold/60 transition-colors">
            <Svg d={Icon.search} size={16} className="text-biz-mute" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Rechercher un contact, une entreprise…"
              className="flex-1 min-w-0 bg-transparent text-[14px] text-biz-cream placeholder:text-biz-mute outline-none"
            />
          </label>
          <Link to="/bizcontacts/contacts/new" aria-label="Nouveau contact" title="Nouveau contact" className="h-12 w-12 shrink-0 rounded-full bg-biz-signal text-biz-ink flex items-center justify-center active:scale-95 transition">
            <Svg d={Icon.plus} size={18} stroke={2} />
          </Link>
        </div>
        <div className="mt-3 -mx-5 px-5 md:mx-0 md:px-0 md:flex-wrap flex gap-2 overflow-x-auto biz-no-scrollbar">
          {FILTERS.map((f) => (
            <Chip key={f.id} active={filter === f.id} onClick={() => setFilter(f.id)}>
              {f.label}
            </Chip>
          ))}
        </div>
      </div>

      <section className="mt-7">
        <SectionTitle meta={q || filter !== "all" ? `${list.length} résultat${list.length > 1 ? "s" : ""}` : `${thisWeek} cette semaine`}>
          {q || filter !== "all" ? "Résultats" : "Rencontres récentes"}
        </SectionTitle>

        {contacts.length === 0 ? (
          <EmptyBook />
        ) : list.length === 0 ? (
          <div className="rounded-[18px] bg-biz-panel border border-biz-line p-6 text-center">
            <p className="text-[15px] text-biz-cream">Aucun contact ne correspond.</p>
            <button type="button" className="mt-2 text-[13px] text-biz-gold" onClick={() => { setQ(""); setFilter("all"); }}>
              Effacer la recherche
            </button>
          </div>
        ) : (
          <div className="space-y-2.5 md:grid md:grid-cols-2 xl:grid-cols-3 md:gap-3 md:space-y-0">
            {list.map((c) => (
              <ContactCard key={c.id} c={c} note={data.lastNote[c.id] || c.met_context} />
            ))}
          </div>
        )}
      </section>

      <MemoRecorder open={memo} onOpenChange={setMemo} contacts={contacts} />
    </Screen>
  );
}

function ContactCard({ c, note }: { c: Contact; note?: string }) {
  const name = fullName(c);
  return (
    <Link to="/bizcontacts/contacts/$id" params={{ id: c.id }} className="block rounded-[18px] bg-biz-panel border border-biz-line hover:border-biz-gold/40 p-3.5 text-biz-cream active:scale-[0.99] transition">
      <div className="flex items-center gap-3">
        <Avatar name={name} src={c.avatar_url} size={40} className="border-0" />
        <div className="flex-1 min-w-0">
          <p className="text-[15px] font-medium truncate">{name}</p>
          <p className="text-[12.5px] text-biz-mute truncate">{roleLine(c.title, c.company)}</p>
        </div>
        <StatusBadge status={c.status} />
      </div>
      {note && <p className="mt-3 text-[13px] leading-snug text-biz-cream/80 border-l border-biz-gold/60 pl-2.5 line-clamp-2">{note}</p>}
    </Link>
  );
}

function EmptyBook() {
  return (
    <div className="rounded-[18px] bg-biz-panel border border-biz-line p-6">
      <p className="font-biz-display text-[22px] text-biz-cream">Votre répertoire est vide</p>
      <p className="mt-1.5 text-[14px] text-biz-mute">Ajoutez votre première rencontre à la main ou photographiez sa carte de visite.</p>
      <div className="mt-5 flex flex-wrap gap-2">
        <Link to="/bizcontacts/contacts/new" className="h-11 px-4 rounded-full bg-biz-signal text-biz-ink text-[13px] font-semibold inline-flex items-center gap-1.5">
          <Svg d={Icon.plus} size={15} stroke={2} /> Nouveau contact
        </Link>
        <Link to="/bizcontacts/scanner" className="h-11 px-4 rounded-full border border-biz-gold/70 text-biz-gold text-[13px] font-medium inline-flex items-center gap-1.5">
          <Svg d={Icon.camera} size={15} /> Scanner une carte
        </Link>
      </div>
    </div>
  );
}
