import { Link, useRouterState, useNavigate } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { MessageSquare, Plug, ScrollText, Settings, LogOut, ChevronsLeft, ChevronsRight, LayoutGrid } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

const NAV = [
  { to: "/skychuck/chat", label: "Chat SKY Chuck", icon: MessageSquare },
  { to: "/skychuck/dashboard", label: "Cockpit", icon: LayoutGrid },
  { to: "/skychuck/apps", label: "Applications", icon: Plug },
  { to: "/skychuck/logs", label: "Journaux", icon: ScrollText },
  { to: "/skychuck/settings", label: "Paramètres", icon: Settings },
];

export function AppShell({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const pathname = useRouterState({ select: (r) => r.location.pathname });
  const navigate = useNavigate();

  const signOut = async () => {
    await supabase.auth.signOut();
    navigate({ to: "/dashboard", replace: true });
  };

  if (pathname.startsWith("/skychuck/chat")) {
    return <div className="min-h-screen w-full">{children}</div>;
  }

  return (
    <div className="flex min-h-screen w-full">
      <aside
        className={`sticky top-0 flex h-screen shrink-0 flex-col border-r border-sidebar-border bg-sidebar transition-all duration-300 ${
          collapsed ? "w-16" : "w-60"
        }`}
       
      >
        <div className="flex items-center gap-2 px-4 py-5">
          <img src="/sky-chuck.png" alt="" className="h-8 w-8 shrink-0 rounded-lg object-cover" />
          {!collapsed && (
            <div className="flex flex-col">
              <span className="font-display text-sm font-semibold leading-none">SKY Chuck</span>
              <span className="text-[10px] text-muted-foreground">Your apps. In one conversation.</span>
            </div>
          )}
        </div>

        <nav className="flex-1 space-y-1 px-2 py-2">
          {NAV.map((item) => {
            const active = pathname.startsWith(item.to);
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`group relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition ${
                  active ? "bg-sidebar-accent text-foreground" : "text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
                }`}
              >
                {active && <span className="absolute left-0 top-1/2 h-6 w-[3px] -translate-y-1/2 rounded-r" style={{ background: "var(--gradient-holo)" }} />}
                <Icon className="h-4 w-4 shrink-0" />
                {!collapsed && <span>{item.label}</span>}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-sidebar-border p-2">
          <button onClick={signOut} className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-muted-foreground hover:bg-sidebar-accent hover:text-foreground">
            <LogOut className="h-4 w-4" /> {!collapsed && <span>Déconnexion</span>}
          </button>
          <button onClick={() => setCollapsed((v) => !v)} className="mt-1 flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-muted-foreground hover:bg-sidebar-accent hover:text-foreground">
            {collapsed ? <ChevronsRight className="h-4 w-4" /> : <ChevronsLeft className="h-4 w-4" />}
            {!collapsed && <span>Replier</span>}
          </button>
        </div>
      </aside>

      <main className="flex-1 min-w-0">
        {children}
      </main>
    </div>
  );
}
