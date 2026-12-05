import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, Outlet } from '@tanstack/react-router';

export const Route = createFileRoute('/_authenticated/skylynk')({
  head: () => importedRouteHead({}, "skylynk · route"), component: SkyLynkLayout });

function SkyLynkLayout() {
  return <div className="skylynk-theme"><Outlet /></div>;
}
