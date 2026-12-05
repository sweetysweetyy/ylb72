import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { listLogs } from "@/skychuck/lib/apps.functions";
import { CheckCircle2, XCircle } from "lucide-react";

export const Route = createFileRoute("/_authenticated/skychuck/logs")({
  head: () => importedRouteHead(({ meta: [{ title: "Journaux — CANDY" }, { name: "description", content: "Historique des appels API." }] }), "skychuck · logs"),
  component: LogsPage,
});

function LogsPage() {
  const fn = useServerFn(listLogs);
  const q = useQuery({ queryKey: ["logs"], queryFn: () => fn(), refetchInterval: 5000 });

  return (
    <div className="mx-auto max-w-6xl px-8 py-10">
      <h1 className="font-display text-3xl font-semibold">Journaux d'appels</h1>
      <p className="mt-1 text-sm text-muted-foreground">200 dernières requêtes exécutées par CANDY et par vous.</p>

      <div className="mt-8 bento-card overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-white/[0.03] text-left text-xs uppercase tracking-widest text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Statut</th>
              <th className="px-4 py-3">App</th>
              <th className="px-4 py-3">Méthode</th>
              <th className="px-4 py-3">Endpoint</th>
              <th className="px-4 py-3">Code</th>
              <th className="px-4 py-3">Durée</th>
              <th className="px-4 py-3">Date</th>
            </tr>
          </thead>
          <tbody>
            {q.data?.map((row) => (
              <tr key={row.id} className="border-t border-white/[0.05]">
                <td className="px-4 py-3">
                  {row.success ? <CheckCircle2 className="h-4 w-4 text-emerald-400"/> : <XCircle className="h-4 w-4 text-red-400"/>}
                </td>
                <td className="px-4 py-3">{row.app_name}</td>
                <td className="px-4 py-3 font-mono text-xs">{row.method}</td>
                <td className="px-4 py-3 font-mono text-xs truncate max-w-xs">{row.endpoint}</td>
                <td className="px-4 py-3">{row.status_code}</td>
                <td className="px-4 py-3">{row.duration_ms}ms</td>
                <td className="px-4 py-3 text-xs text-muted-foreground">{new Date(row.created_at).toLocaleString("fr")}</td>
              </tr>
            ))}
            {!q.data?.length && (
              <tr><td colSpan={7} className="px-4 py-12 text-center text-sm text-muted-foreground">Aucun appel encore.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
