import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, Outlet } from "@tanstack/react-router";
import { useContactsRealtime } from "@/bizcontacts/lib/realtime";
import { useBizBodyTheme } from "@/bizcontacts/lib/theme";

export const Route = createFileRoute("/_authenticated/bizcontacts")({
  head: () => importedRouteHead({}, "bizcontacts · route"),
  component: BizLayout,
});

function BizLayout() {
  useContactsRealtime();
  useBizBodyTheme();
  return (
    <div className="bizcontacts-theme min-h-screen">
      <Outlet />
    </div>
  );
}
