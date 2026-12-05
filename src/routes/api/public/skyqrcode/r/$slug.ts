import { createFileRoute } from '@tanstack/react-router';
export const Route = createFileRoute('/api/public/skyqrcode/r/$slug')({ server: { handlers: { GET: async ({ request, params }) => {
 if (!/^[a-z0-9]{4,32}$/i.test(params.slug)) return new Response('QR Code introuvable', { status: 404 });
 try { const { resolveScan } = await import('@/skyqrcode/lib/redirect.server'); const destination = await resolveScan(params.slug, request);
 if (!destination) return new Response('QR Code introuvable', { status: 404 });
 return new Response(null, { status: 302, headers: { Location: destination, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
 } catch { return new Response('Service temporairement indisponible', { status: 503 }); }
} } } });
