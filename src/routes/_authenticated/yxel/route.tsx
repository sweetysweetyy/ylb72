import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, Outlet } from "@tanstack/react-router";
import { useEffect } from "react";

export const Route = createFileRoute("/_authenticated/yxel")({
  head: () => importedRouteHead(({
    links: [
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Inter+Tight:wght@300..800&family=Montserrat:ital,wght@0,300..900;1,300..900&family=Poppins:wght@300;400;500;600;700;800;900&family=DM+Serif+Display:ital@0;1&family=Playfair+Display:ital,wght@0,400..900;1,400..900&family=Bebas+Neue&family=Archivo+Black&display=swap",
      },
    ],
  }), "yxel · route"),
  component: YxelLayout,
});

function YxelLayout() {
  // Dialogs portal to <body>, so the theme class is mirrored there.
  useEffect(() => {
    document.body.classList.add("yxel-theme");
    return () => document.body.classList.remove("yxel-theme");
  }, []);
  return (
    <div className="yxel-theme min-h-screen">
      <Outlet />
    </div>
  );
}
