import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute } from '@tanstack/react-router';
import { LinkWorkspace } from '@/skylynk/components/LinkWorkspace';

export const Route = createFileRoute('/_authenticated/skylynk/dashboard')({
  head: () => importedRouteHead(({ meta: [{ title: 'SkyLynk · Liens courts & QR code' }, { name: 'description', content: 'Créez des liens courts personnalisés et des QR codes avec un historique privé.' }] }), "skylynk · dashboard"),
  component: () => <LinkWorkspace />,
});
