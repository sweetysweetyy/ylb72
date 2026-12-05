import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/nexusjob/")({
  head: () => importedRouteHead({}, "nexusjob · Accueil"),
  beforeLoad: () => {
    throw redirect({ to: "/nexusjob/dashboard" });
  },
});
