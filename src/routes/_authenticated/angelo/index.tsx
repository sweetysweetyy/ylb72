import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, redirect } from "@tanstack/react-router";
export const Route = createFileRoute("/_authenticated/angelo/")({
  head: () => importedRouteHead({}, "angelo · Accueil"), beforeLoad: () => { throw redirect({ to: "/angelo/tableau-de-bord" }); } });
