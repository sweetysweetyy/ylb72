import { createFileRoute } from "@tanstack/react-router";

// Google OAuth redirect target for AgentWebSky. The signed `state` identifies the user; no session needed.
export const Route = createFileRoute("/api/public/agentwebsky-google/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const code = url.searchParams.get("code");
        const state = url.searchParams.get("state");
        const { readState, exchangeCode } = await import("@/agentwebsky/lib/gmail.server");
        const st = state ? await readState(state) : null;
        if (!st) return new Response("Lien d'autorisation invalide ou expiré.", { status: 400 });
        const back = (q: string) => Response.redirect(`${st.o}/agentwebsky/dashboard?gmail=${q}`, 302);
        if (!code) return back("refused");
        try {
          const { refreshToken, email } = await exchangeCode(st.u, code, st.o);
          if (!refreshToken) return back("error");
          const { encryptSecret } = await import("@/agentwebsky/lib/crypto.server");
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { aws } = await import("@/agentwebsky/lib/db");
          const { error } = await aws(supabaseAdmin).from("aws_agent_settings").upsert({
            user_id: st.u,
            google_email: email || null,
            google_refresh_token_encrypted: await encryptSecret(refreshToken),
            updated_at: new Date().toISOString(),
          });
          if (error) throw new Error(error.message);
          return back("ok");
        } catch (e) {
          console.error("agentwebsky google callback", e);
          return back("error");
        }
      },
    },
  },
});