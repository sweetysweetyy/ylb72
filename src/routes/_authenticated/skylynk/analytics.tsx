import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute } from '@tanstack/react-router';
import { LinkWorkspace } from '@/skylynk/components/LinkWorkspace';

export const Route = createFileRoute('/_authenticated/skylynk/analytics')({
  validateSearch: (search: Record<string, unknown>): { link?: string } => {
    const link = search['link'];
    return typeof link === 'string' && /^[0-9a-f-]{36}$/i.test(link) ? { link } : {};
  },
  head: () => importedRouteHead(({ meta: [{ title: 'SkyLynk · Analytique' }, { name: 'description', content: 'Suivez les ouvertures QR, les clics et l’activité de vos liens sur 7 ou 30 jours.' }] }), "skylynk · analytics"),
  component: Analytics,
});
function Analytics() {
  const { link } = Route.useSearch();
  return <LinkWorkspace analytics initialLinkId={link ?? null} />;
}
