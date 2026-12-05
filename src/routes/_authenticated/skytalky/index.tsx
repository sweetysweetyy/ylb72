import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/skytalky/")({
  head: () => importedRouteHead({}, "skytalky · Accueil"),
  beforeLoad: () => {
    throw redirect({ to: "/skytalky/dashboard" });
  },
});
