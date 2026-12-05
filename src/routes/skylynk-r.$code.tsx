import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute } from '@tanstack/react-router';
import { linkCodeSchema } from '@/skylynk/lib/link-schema';

// Public SkyLynk redirect: resolves the code via sl_track_link_visit (destination only, no owner data).
export const Route = createFileRoute('/skylynk-r/$code')({
  head: () => importedRouteHead(({ meta: [{ title: 'Ouvrir le lien · SkyLynk' }, { name: 'robots', content: 'noindex' }] }), "skylynk-r · code"),
  server: { handlers: { GET: async ({ params, request }) => {
    if (!linkCodeSchema.safeParse(params.code).success) return new Response('Lien introuvable.', { status: 404 });
    const { resolveDestination } = await import('@/skylynk/lib/redirect.server');
    const destination = await resolveDestination(params.code, request);
    if (!destination) return new Response('Ce lien n’existe pas.', { status: 404 });
    return new Response(null, { status: 302, headers: { Location: destination, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
  } } },
  component: () => <main style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center' }}>Lien introuvable.</main>,
});
