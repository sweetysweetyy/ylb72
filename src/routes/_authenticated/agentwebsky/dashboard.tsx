import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { LogOut } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { SitesPanel } from "@/agentwebsky/components/SitesPanel";
import { AgentSettingsPanel } from "@/agentwebsky/components/AgentSettingsPanel";
import { AgentConsole } from "@/agentwebsky/components/AgentConsole";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/agentwebsky/dashboard")({
  head: () => ({
    meta: [
      { title: "Agent Web IA — commandez vos sites à la voix" },
      { name: "description", content: "Un agent IA qui navigue, se connecte et agit réellement sur vos sites web à partir d'une commande vocale." },
      { property: "og:title", content: "Agent Web IA — commandez vos sites à la voix" },
      { property: "og:description", content: "Réservations, commandes, démarches : dites-le, l'agent le fait sur un vrai navigateur." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AgentWebSkyDashboard,
});

function AgentWebSkyDashboard() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  async function handleSignOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <header className="mb-8 flex items-center justify-between">
        <div>
          <div className="font-mono text-xs uppercase tracking-[0.3em] text-primary">Agent Web IA</div>
          <h1 className="text-2xl font-bold">Que dois-je faire pour vous ?</h1>
        </div>
        <Button variant="ghost" size="sm" onClick={handleSignOut}><LogOut /> Déconnexion</Button>
      </header>
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <AgentConsole />
        <aside className="space-y-6">
          <SitesPanel />
          <AgentSettingsPanel />
        </aside>
      </div>
    </div>
  );
}