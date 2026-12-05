import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, Outlet } from "@tanstack/react-router";
import { AppShell } from "@/skychuck/components/AppShell";

export const Route = createFileRoute("/_authenticated/skychuck")({
  head: () => importedRouteHead({}, "skychuck · route"), component: SkyChuckLayout });

function SkyChuckLayout() {
  return (
    <div className="skychuck-theme">
      <AppShell>
        <Outlet />
      </AppShell>
    </div>
  );
}
