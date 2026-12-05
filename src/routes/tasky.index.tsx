import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/tasky/")({
  head: () => importedRouteHead({}, "tasky · Accueil"),
  beforeLoad: () => { throw redirect({ to: "/skytask" }); },
});
