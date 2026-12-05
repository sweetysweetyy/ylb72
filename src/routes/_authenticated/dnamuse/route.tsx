import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, Outlet } from "@tanstack/react-router";
import { useEffect } from "react";

export const Route = createFileRoute("/_authenticated/dnamuse")({
  head: () => importedRouteHead({}, "dnamuse · route"),
  component: DnaMuseLayout,
});

function DnaMuseLayout() {
  useEffect(() => {
    document.body.classList.add("dnamuse-theme");
    return () => document.body.classList.remove("dnamuse-theme");
  }, []);

  return (
    <div className="dnamuse-theme min-h-screen">
      <Outlet />
    </div>
  );
}