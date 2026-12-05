import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/agentwebsky/")({
  head: () => importedRouteHead({}, "agentwebsky · Accueil"),
  beforeLoad: () => {
    throw redirect({ to: "/agentwebsky/dashboard" });
  },
});