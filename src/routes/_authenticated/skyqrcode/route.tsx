import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, Outlet } from '@tanstack/react-router';
import { useEffect } from 'react';
export const Route = createFileRoute('/_authenticated/skyqrcode')({
  head: () => importedRouteHead({}, "skyqrcode · route"), component: Layout });
function Layout() { useEffect(() => { document.body.classList.add('skyqrcode-theme'); return () => { document.body.classList.remove('skyqrcode-theme'); }; }, []); return <div className="skyqrcode-theme"><Outlet /></div>; }
