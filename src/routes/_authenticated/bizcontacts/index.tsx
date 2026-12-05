import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/bizcontacts/")({
  head: () => importedRouteHead({}, "bizcontacts · Accueil"),
  beforeLoad: () => {
    throw redirect({ to: "/bizcontacts/dashboard" });
  },
});
