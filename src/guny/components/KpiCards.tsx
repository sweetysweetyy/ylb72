import type { Kpis } from "@/guny/lib/kpi";

export function KpiCards({ k }: { k: Kpis }) {
  const cards = [
    { label: "Acceptés", value: k.accepted },
    { label: "Délivrés", value: k.delivered, sub: `${k.deliveryRate} %` },
    { label: "Ouvertures uniques", value: k.uniqueOpened, sub: `${k.openRate} % · ${k.opened} au total` },
    { label: "Clics uniques", value: k.uniqueClicked, sub: `${k.clickRate} % · ${k.clicked} au total` },
    { label: "Rebonds", value: k.bounced },
    { label: "Désinscriptions", value: k.unsubscribed },
    { label: "Plaintes spam", value: k.complained },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {cards.map((c) => (
        <div key={c.label} className="rounded-2xl border bg-card p-4">
          <div className="font-display text-3xl">{c.value}</div>
          <div className="text-sm text-muted-foreground">{c.label}</div>
          {c.sub && <div className="mt-1 text-xs text-muted-foreground">{c.sub}</div>}
        </div>
      ))}
    </div>
  );
}
