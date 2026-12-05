import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/dnamuse/")({
  head: () => importedRouteHead({}, "dnamuse · Accueil"),
  beforeLoad: () => {
    throw redirect({ to: "/dnamuse/dashboard" });
  },
});