import { createFileRoute, redirect } from "@tanstack/react-router";
import { importedRouteHead } from "@/lib/imported-route-head";

export const Route = createFileRoute("/_authenticated/guny/")({
  head: () => importedRouteHead({}, "Mailcraft — Studio email"),
  beforeLoad: () => { throw redirect({ to: "/guny/dashboard" }); },
});
