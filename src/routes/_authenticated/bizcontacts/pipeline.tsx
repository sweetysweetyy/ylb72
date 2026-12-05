import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Avatar, Chip, Icon, Screen, SectionTitle, StatusBadge, Svg } from "@/bizcontacts/components/kit";
import { followupLabel, fullName, isUrgent, roleLine, scoreBars, STATUSES } from "@/bizcontacts/lib/contacts";
import { contactsQuery } from "@/bizcontacts/lib/queries";

export const Route = createFileRoute("/_authenticated/bizcontacts/pipeline")({
  head: () => ({
    meta: [
      { title: "Pipeline — Biz Contacts" },
      { name: "description", content: "Suivez vos relations par score, statut et relances urgentes." },
      { property: "og:title", content: "Pipeline — Biz Contacts" },
      { property: "og:description", content: "Suivez vos relations par score, statut et relances urgentes." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(contactsQuery),
  component: PipelinePage,
});

type SortKey = "score" | "urgent" | "recent";

function PipelinePage() {
  const { data } = useSuspenseQuery(contactsQuery);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<string>("all");
  const [sort, setSort] = useState<SortKey>("score");

  const now = new Date();
  const urgentCount = data.contacts.filter((c) => isUrgent(c, now)).length;

  const list = useMemo(() => {
    const term = q.trim().toLowerCase();
    return data.contacts
      .filter((c) => {
        if (status === "urgent" ? !isUrgent(c) : status !== "all" && c.status !== status) return false;
        if (!term) return true;
        return [c.first_name, c.last_name, c.company, c.title, c.email].join(" ").toLowerCase().includes(term);
      })
      .sort((a, b) => {
        if (sort === "score") return b.relation_score - a.relation_score;
        if (sort === "urgent") {
          const ta = a.next_followup_at ? new Date(a.next_followup_at).getTime() : Number.MAX_SAFE_INTEGER;
          const tb = b.next_followup_at ? new Date(b.next_followup_at).getTime() : Number.MAX_SAFE_INTEGER;
          return ta - tb;
        }
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });
  }, [data.contacts, q, status, sort]);

  return (
    <Screen>
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-[10px] tracking-[0.3em] uppercase text-biz-gold font-biz-mono">Pipeline relationnel</p>
          <h1 className="mt-1 font-biz-display text-[28px] leading-tight text-biz-cream">Relances & scores</h1>
        </div>
        <div className="text-right">
          <p className="font-biz-mono text-[22px] leading-none font-semibold text-biz-signal">{urgentCount}</p>
          <p className="mt-1 text-[11px] text-biz-mute">relances urgentes</p>
        </div>
      </div>

      <div className="mt-5 lg:flex lg:items-center lg:justify-between lg:gap-4">
        <label className="flex-1 lg:max-w-[440px] h-12 rounded-full bg-biz-panel border border-biz-line flex items-center gap-2.5 px-4 focus-within:border-biz-gold/60 transition-colors">
          <Svg d={Icon.search} size={16} className="text-biz-mute" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Filtrer le pipeline…"
            className="flex-1 min-w-0 bg-transparent text-[14px] text-biz-cream placeholder:text-biz-mute outline-none"
          />
        </label>

        <div className="mt-3 lg:mt-0 flex items-center gap-2 text-[12px] text-biz-mute">
          <span>Trier :</span>
          {([["score", "Score"], ["urgent", "Relance"], ["recent", "Récent"]] as const).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setSort(k)}
              className={sort === k ? "text-biz-gold font-medium cursor-pointer" : "text-biz-mute hover:text-biz-cream cursor-pointer"}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3 -mx-5 px-5 md:mx-0 md:px-0 md:flex-wrap flex gap-2 overflow-x-auto biz-no-scrollbar">
        <Chip active={status === "all"} onClick={() => setStatus("all")}>Tous</Chip>
        <Chip active={status === "urgent"} onClick={() => setStatus("urgent")}>Relances</Chip>
        {STATUSES.map((s) => (
          <Chip key={s.id} active={status === s.id} onClick={() => setStatus(s.id)}>{s.plural}</Chip>
        ))}
      </div>

      <section className="mt-6">
        <SectionTitle meta={`${list.length} contact${list.length > 1 ? "s" : ""}`}>Contacts</SectionTitle>
        {list.length === 0 ? (
          <div className="rounded-[18px] bg-biz-panel border border-biz-line p-6 text-center text-[14px] text-biz-mute">
            Aucun contact dans cette vue.
          </div>
        ) : (
          <div className="space-y-2.5 md:grid md:grid-cols-2 xl:grid-cols-3 md:gap-3 md:space-y-0">
            {list.map((c) => {
              const lit = scoreBars(c.relation_score);
              const urgent = isUrgent(c, now);
              return (
                <Link key={c.id} to="/bizcontacts/contacts/$id" params={{ id: c.id }} className="block rounded-[18px] bg-biz-panel border border-biz-line hover:border-biz-gold/40 p-3.5 text-biz-cream active:scale-[0.99] transition">
                  <div className="flex items-center gap-3">
                    <Avatar name={fullName(c)} src={c.avatar_url} size={40} className="border-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-[15px] font-medium truncate">{fullName(c)}</p>
                      <p className="text-[12.5px] text-biz-mute truncate">{roleLine(c.title, c.company)}</p>
                    </div>
                    <StatusBadge status={c.status} />
                  </div>
                  <div className="mt-3 pt-2.5 border-t border-biz-line flex items-center justify-between text-[12px]">
                    <div className="flex items-center gap-2">
                      <span className="font-biz-mono text-biz-cream">{c.relation_score}%</span>
                      <span className="flex items-end gap-[3px] h-3.5" aria-hidden>
                        {[0, 1, 2, 3, 4].map((i) => (
                          <i key={i} className={`w-[3px] rounded-full ${i < lit ? "bg-biz-gold" : "bg-biz-line"}`} style={{ height: 6 + i * 2 }} />
                        ))}
                      </span>
                    </div>
                    <span className={urgent ? "font-biz-mono font-semibold text-biz-signal" : "font-biz-mono text-biz-mute"}>
                      Relance {followupLabel(c.next_followup_at, now)}
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </Screen>
  );
}