import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export const listConversations = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("chk_chat_conversations")
      .select("id, title, selected_app_ids, created_at, updated_at")
      .order("updated_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const createConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({
      title: z.string().max(200).default("Nouvelle conversation"),
      selected_app_ids: z.array(z.string().uuid()).default([]),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { data: row, error } = await context.supabase
      .from("chk_chat_conversations")
      .insert({
        user_id: context.userId,
        title: data.title,
        selected_app_ids: data.selected_app_ids,
      })
      .select("id, title, selected_app_ids, created_at, updated_at")
      .single();
    if (error) throw new Error(error.message);
    return row;
  });

export const updateConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({
      id: z.string().uuid(),
      title: z.string().max(200).optional(),
      selected_app_ids: z.array(z.string().uuid()).optional(),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const patch: { title?: string; selected_app_ids?: string[] } = {};
    if (data.title !== undefined) patch.title = data.title;
    if (data.selected_app_ids !== undefined) patch.selected_app_ids = data.selected_app_ids;
    const { error } = await context.supabase
      .from("chk_chat_conversations")
      .update(patch)
      .eq("id", data.id)
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const deleteConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("chk_chat_conversations")
      .delete()
      .eq("id", data.id)
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const listMessages = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ conversation_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: rows, error } = await context.supabase
      .from("chk_chat_messages")
      .select("id, role, content, metadata, created_at")
      .eq("conversation_id", data.conversation_id)
      .order("created_at", { ascending: true });
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

// The main chat call: CANDY agent with tool-use over connected apps
const SendInput = z.object({
  conversation_id: z.string().uuid(),
  message: z.string().min(1).max(8000),
});

interface ChatMsg {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: Array<{ id: string; type: "function"; function: { name: string; arguments: string } }>;
  tool_call_id?: string;
  name?: string;
}

export const sendMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => SendInput.parse(d))
  .handler(async ({ data, context }) => {
    const LOVABLE_API_KEY = process.env.LOVABLE_API_KEY;
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY manquant");

    // Load conversation
    const { data: convo, error: convoErr } = await context.supabase
      .from("chk_chat_conversations")
      .select("id, title, selected_app_ids")
      .eq("id", data.conversation_id)
      .eq("user_id", context.userId)
      .single();
    if (convoErr || !convo) throw new Error("Conversation introuvable");

    // Load settings
    const { data: settings } = await context.supabase
      .from("chk_user_settings")
      .select("ai_model, system_prompt")
      .eq("user_id", context.userId)
      .maybeSingle();
    const { resolveAppAiModel } = await import("@/lib/ai-models.server");
    const model = await resolveAppAiModel(context.supabase, context.userId, "skychuck", settings?.ai_model || "google/gemini-3.6-flash");

    // Load selected apps
    const appIds: string[] = convo.selected_app_ids ?? [];
    const { data: apps } = await context.supabase
      .from("chk_connected_apps")
      .select("id, app_name, base_url, description, auth_scheme, status")
      .in("id", appIds.length ? appIds : ["00000000-0000-0000-0000-000000000000"]);
    const activeApps = (apps ?? []).filter((a) => a.status === "active");

    // Load message history
    const { data: history } = await context.supabase
      .from("chk_chat_messages")
      .select("role, content, metadata")
      .eq("conversation_id", data.conversation_id)
      .order("created_at", { ascending: true })
      .limit(30);

    // Save user message
    await context.supabase.from("chk_chat_messages").insert({
      conversation_id: data.conversation_id,
      user_id: context.userId,
      role: "user",
      content: data.message,
    });

    // Build system prompt
    const appList = activeApps.map((a) =>
      `- ${a.app_name} (id: ${a.id}) — base ${a.base_url}${a.description ? ` — ${a.description}` : ""}`,
    ).join("\n") || "(aucune application sélectionnée)";

    const systemPrompt = `Tu es CANDY, un agent IA d'automatisation multi-app. Tu comprends parfaitement les intentions en langage naturel, en français par défaut.

Applications actuellement connectées et sélectionnées par l'utilisateur :
${appList}

RÈGLES :
1. Utilise l'outil "call_connected_app" pour exécuter des requêtes HTTP réelles vers ces applications.
2. Choisis toujours l'app_id exact de la liste ci-dessus, la méthode HTTP correcte, et un endpoint (chemin relatif à la base URL).
3. Après un appel, résume les résultats de façon claire et actionnable pour l'utilisateur.
4. Si aucune app n'est sélectionnée ou si l'action demandée ne correspond à aucune app connectée, explique-le et propose de connecter l'app pertinente.
5. Sois concis, précis, professionnel.

${settings?.system_prompt ? `Instructions supplémentaires : ${settings.system_prompt}` : ""}`;

    const tools = [{
      type: "function" as const,
      function: {
        name: "call_connected_app",
        description: "Exécute un appel HTTP REST vers une application connectée par l'utilisateur.",
        parameters: {
          type: "object",
          properties: {
            app_id: { type: "string", description: "UUID de l'application connectée" },
            method: { type: "string", enum: ["GET", "POST", "PUT", "PATCH", "DELETE"] },
            endpoint: { type: "string", description: "Chemin relatif, ex: /users ou /v1/messages" },
            body: { type: "object", description: "Corps JSON optionnel", additionalProperties: true },
            query: { type: "object", description: "Paramètres querystring optionnels", additionalProperties: true },
          },
          required: ["app_id", "method", "endpoint"],
        },
      },
    }];

    const messages: ChatMsg[] = [
      { role: "system", content: systemPrompt },
      ...(history ?? []).map((m) => ({
        role: m.role as ChatMsg["role"],
        content: m.content,
      })),
      { role: "user", content: data.message },
    ];

    const { callApi } = await import("@/skychuck/lib/http-service.server");
    const { decryptSecret } = await import("@/skychuck/lib/crypto.server");

    const toolLog: Array<{ name: string; args: string; result: string }> = [];
    let finalContent = "";

    for (let step = 0; step < 6; step++) {
      const resp = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${LOVABLE_API_KEY}`,
        },
        body: JSON.stringify({ model, messages, tools, tool_choice: "auto" }),
      });

      if (!resp.ok) {
        const errTxt = await resp.text();
        if (resp.status === 429) throw new Error("Limite de requêtes IA atteinte, réessayez dans un instant.");
        if (resp.status === 402) throw new Error("Crédits Lovable AI épuisés.");
        throw new Error(`Erreur IA (${resp.status}): ${errTxt.slice(0, 200)}`);
      }

      const json = await resp.json();
      const choice = json.choices?.[0];
      const msg = choice?.message;
      if (!msg) throw new Error("Réponse IA invalide");

      if (msg.tool_calls?.length) {
        messages.push({ role: "assistant", content: msg.content ?? null, tool_calls: msg.tool_calls });
        for (const tc of msg.tool_calls) {
          let args: { app_id: string; method: string; endpoint: string; body?: unknown; query?: Record<string, string | number | boolean> } = { app_id: "", method: "GET", endpoint: "/" };
          try { args = JSON.parse(tc.function.arguments); } catch { /* noop */ }

          const app = activeApps.find((a) => a.id === args.app_id);
          let toolResult: unknown;
          if (!app) {
            toolResult = { error: "app_id introuvable ou non actif" };
          } else {
            const { data: full } = await context.supabase
              .from("chk_connected_apps")
              .select("api_key_encrypted, auth_scheme, base_url")
              .eq("id", app.id)
              .eq("user_id", context.userId)
              .single();
            if (!full) {
              toolResult = { error: "app introuvable" };
            } else {
              const apiKey = await decryptSecret(full.api_key_encrypted);
              const res = await callApi({
                baseUrl: full.base_url,
                apiKey,
                authScheme: (full.auth_scheme as "bearer" | "apikey" | "basic" | "none") ?? "bearer",
                method: args.method as "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
                endpoint: args.endpoint,
                body: args.body,
                query: args.query,
              });
              await context.supabase.from("chk_api_call_logs").insert({
                user_id: context.userId,
                app_id: app.id,
                app_name: app.app_name,
                endpoint: args.endpoint,
                method: args.method,
                status_code: res.status,
                duration_ms: res.durationMs,
                success: res.ok,
                error_message: res.error ?? null,
              });
              toolResult = res.ok
                ? { ok: true, status: res.status, data: res.data }
                : { ok: false, status: res.status, error: res.error, data: res.data };
            }
          }

          toolLog.push({ name: app?.app_name ?? "unknown", args: JSON.stringify(args), result: JSON.stringify(toolResult).slice(0, 4000) });
          messages.push({
            role: "tool",
            tool_call_id: tc.id,
            name: "call_connected_app",
            content: JSON.stringify(toolResult).slice(0, 8000),
          });
        }
        continue;
      }

      finalContent = msg.content ?? "";
      break;
    }

    if (!finalContent) finalContent = "…";

    await context.supabase.from("chk_chat_messages").insert({
      conversation_id: data.conversation_id,
      user_id: context.userId,
      role: "assistant",
      content: finalContent,
      metadata: toolLog.length ? { tools: toolLog } : null,
    });

    await context.supabase
      .from("chk_chat_conversations")
      .update({ updated_at: new Date().toISOString() })
      .eq("id", data.conversation_id);

    return { content: finalContent, tools: toolLog };
  });
