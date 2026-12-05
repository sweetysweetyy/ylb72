import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { listApps, listLogs } from "@/skychuck/lib/apps.functions";
import { listConversations } from "@/skychuck/lib/chat.functions";
import { Plug, MessageSquare, Activity, Sparkles } from "lucide-react";

export const Route = createFileRoute("/_authenticated/skychuck/dashboard")({
  head: () => importedRouteHead(({ meta: [{ title: "Cockpit — CANDY" }, { name: "description", content: "Vue d'ensemble de votre plateforme CANDY." }] }), "skychuck · dashboard"),
  component: Dashboard,
});

function Dashboard() {
  const appsFn = useServerFn(listApps);
  const logsFn = useServerFn(listLogs);
  const convFn = useServerFn(listConversations);
  const apps = useQuery({ queryKey: ["apps"], queryFn: () => appsFn() });
  const logs = useQuery({ queryKey: ["logs"], queryFn: () => logsFn() });
  const conv = useQuery({ queryKey: ["convos"], queryFn: () => convFn() });

  const activeApps = apps.data?.filter((a) => a.status === "active").length ?? 0;
  const successRate = logs.data?.length
    ? Math.round((logs.data.filter((l) => l.success).length / logs.data.length) * 100)
    : 100;

  return (
    <div className="mx-auto max-w-6xl px-8 py-10">
      <header>
        <span className="badge-live inline-flex items-center rounded-full px-3 py-1 text-xs">Système opérationnel</span>
        <h1 className="mt-4 font-display text-4xl font-semibold">
          Bienvenue dans votre <span className="holo-text">cockpit CANDY</span>
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">Vue d'ensemble en temps réel de vos agents et connexions.</p>
      </header>

      <div className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Stat icon={Plug} label="Apps connectées" value={String(apps.data?.length ?? 0)} sub={`${activeApps} actives`} />
        <Stat icon={MessageSquare} label="Conversations" value={String(conv.data?.length ?? 0)} sub="avec CANDY" />
        <Stat icon={Activity} label="Appels API" value={String(logs.data?.length ?? 0)} sub={`${successRate}% succès`} />
        <Stat icon={Sparkles} label="Agent" value="CANDY" sub="v1.0 · en ligne" />
      </div>

      <div className="mt-8 grid gap-4 md:grid-cols-3">
        <Link to="/skychuck/chat" className="bento-card bento-card-hover p-6 md:col-span-2">
          <div className="flex items-center gap-3">
            <Sparkles className="h-5 w-5 text-[color:var(--holo-3)]" />
            <h3 className="font-display text-xl">Discuter avec CANDY</h3>
          </div>
          <p className="mt-3 text-sm text-muted-foreground">
            Sélectionnez vos apps, décrivez votre intention, CANDY exécute les bons appels API pour vous.
          </p>
          <span className="mt-6 inline-block text-xs text-[color:var(--holo-3)]">Ouvrir le chat →</span>
        </Link>
        <Link to="/skychuck/apps" className="bento-card bento-card-hover p-6">
          <Plug className="h-5 w-5 text-[color:var(--holo-3)]" />
          <h3 className="mt-3 font-display text-xl">Connecter une app</h3>
          <p className="mt-2 text-sm text-muted-foreground">Toute API REST via clé API.</p>
        </Link>
      </div>

      <div className="mt-6 bento-card p-6">
        <h3 className="font-display text-lg font-semibold">Derniers appels</h3>
        <div className="mt-4 space-y-2">
          {logs.data?.slice(0, 6).map((l) => (
            <div key={l.id} className="flex items-center justify-between text-sm">
              <div className="flex items-center gap-3">
                <span className={`h-2 w-2 rounded-full ${l.success ? "bg-emerald-400" : "bg-red-400"}`}></span>
                <span className="font-mono text-xs text-muted-foreground">{l.method}</span>
                <span>{l.app_name}</span>
                <span className="font-mono text-xs text-muted-foreground truncate max-w-xs">{l.endpoint}</span>
              </div>
              <span className="text-xs text-muted-foreground">{l.duration_ms}ms</span>
            </div>
          ))}
          {!logs.data?.length && <p className="text-sm text-muted-foreground">Aucun appel encore.</p>}
        </div>
      </div>
    </div>
  );
}

function Stat({ icon: Icon, label, value, sub }: { icon: React.ComponentType<{ className?: string }>; label: string; value: string; sub: string }) {
  return (
    <div className="bento-card bento-card-hover p-6">
      <Icon className="h-5 w-5 text-[color:var(--holo-3)]" />
      <div className="mt-4 font-display text-3xl font-semibold">{value}</div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-[10px] text-muted-foreground">{sub}</div>
    </div>
  );
}
