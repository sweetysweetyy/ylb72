import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/pulsesupport/")({
  head: () => importedRouteHead({}, "pulsesupport · Accueil"),
  beforeLoad: () => {
    throw redirect({ to: "/pulsesupport/dashboard" });
  },
});
