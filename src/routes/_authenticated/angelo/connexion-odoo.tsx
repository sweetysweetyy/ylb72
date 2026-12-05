import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/angelo/connexion-odoo")({
  head: () => importedRouteHead({}, "angelo · connexion-odoo"),
  beforeLoad: () => { throw redirect({ to: "/settings", search: { tab: "odoo" } }); },
});
