import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/guny/integrations/cron-auth";
export const Route = createFileRoute("/api/public/guny-cron-diffusion")({
  server: { handlers: { POST: async ({ request }) => {
    // Owner-configured external cron secret, or Lovable's managed scheduler token.
    const customSecret = process.env["DIFFUSION_CRON_SECRET"];
    let authorized = false;
    if (customSecret && customSecret.length >= 32) {
      const { createHash, timingSafeEqual } = await import("node:crypto");
      const provided = request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
      authorized = timingSafeEqual(createHash("sha256").update(provided).digest(), createHash("sha256").update(customSecret).digest());
    }
    if (!authorized) { const denied = await authenticateCronRequest(request); if (denied) return denied; }
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { diffusionDb } = await import("@/guny/lib/diffusion-db");
      const { runDiffusion } = await import("@/guny/lib/diffusion.server");
      return Response.json(await runDiffusion(diffusionDb(supabaseAdmin)), { headers: { "Cache-Control": "no-store" } });
    } catch (error) { console.error("Cron diffusion", error); return Response.json({ error: "Exécution automatique interrompue." }, { status: 500 }); }
  } } },
});