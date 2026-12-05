import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { BarChart3, LogOut, Settings, GitBranch, Users, ListChecks } from "lucide-react";
import { Button } from "@/guny/components/ui/button";
import { Logo } from "@/guny/components/Logo";
import { supabase } from "@/integrations/supabase/client";

export function AppHeader() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }
  return (
    <header className="sticky top-0 z-20 border-b bg-background/85 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3">
        <Logo to="/guny/dashboard" />
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" asChild><Link to="/guny/contacts"><Users className="size-4" /><span className="hidden sm:inline">Contacts</span></Link></Button>
          <Button variant="ghost" size="sm" asChild><Link to="/guny/lists"><ListChecks className="size-4" /><span className="hidden sm:inline">Listes</span></Link></Button>
          <Button variant="ghost" size="sm" asChild><Link to="/guny/diffusion"><GitBranch className="size-4" /><span className="hidden sm:inline">Diffusion</span></Link></Button>
          <Button variant="ghost" size="sm" asChild><Link to="/guny/consolidation"><BarChart3 className="size-4" /><span className="hidden sm:inline">Consolidation</span></Link></Button>
          <Button variant="ghost" size="sm" asChild><Link to="/guny/settings"><Settings className="size-4" /><span className="hidden sm:inline">Paramètres</span></Link></Button>
          <Button variant="ghost" size="sm" onClick={signOut}><LogOut className="size-4" /><span className="hidden sm:inline">Déconnexion</span></Button>
        </div>
      </div>
    </header>
  );
}
