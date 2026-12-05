import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/_authenticated/skylynk/')({
  head: () => importedRouteHead({}, "skylynk · Accueil"),
  beforeLoad: () => { throw redirect({ to: '/skylynk/dashboard' }); },
});
