import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, Outlet } from "@tanstack/react-router";
import { useEffect } from "react";

export const Route = createFileRoute("/_authenticated/skytalky")({
  head: () => importedRouteHead({}, "skytalky · route"),
  component: SkyTalkyLayout,
});

function SkyTalkyLayout() {
  useEffect(() => {
    document.body.classList.add("skytalky-theme");
    return () => document.body.classList.remove("skytalky-theme");
  }, []);

  return (
    <div className="skytalky-theme min-h-screen">
      <Outlet />
    </div>
  );
}
