import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, Outlet } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/ocktavus/agent")({
  head: () => importedRouteHead({}, "ocktavus · agent"),
  component: () => <Outlet />,
});
