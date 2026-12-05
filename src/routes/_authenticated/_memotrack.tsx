import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, Outlet } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/_memotrack")({
  head: () => importedRouteHead({}, "_memotrack"),
  component: () => (
    <div className="memotrack">
      <Outlet />
    </div>
  ),
});
