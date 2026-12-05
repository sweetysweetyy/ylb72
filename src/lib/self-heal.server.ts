// Niveau 3 d'auto-correction : après un échec, l'IA diagnostique la cause,
// assouplit les consignes des outils/agents concernés, puis l'exécution est relancée une fois.
import type { SupabaseClient } from "@supabase/supabase-js";

type Fix = { kind: "tool" | "agent"; id: string; new_text: string; reason: string };

export async function selfHeal(db: SupabaseClient, executionId: string, automationId: string, userId: string, error: string) {
  const key = process.env.LOVABLE_API_KEY;
  if (!key) return { fixed: false, summary: "LOVABLE_API_KEY manquant" };
  const [{ data: agents }, { data: tools }, { data: actions }] = await Promise.all([
    db.from("mm_agents").select("id,name,instructions").eq("automation_id", automationId),
    db.from("mm_agent_tools").select("id,name,description").eq("user_id", userId).eq("enabled", true),
    db.from("mm_execution_actions").select("tool,label,status,error,input").eq("execution_id", executionId).order("started_at", { ascending: true }).limit(40),
  ]);
  const { resolveAppAiModel } = await import("./ai-models.server");
  const model = await resolveAppAiModel(db as never, userId, "mymackenzy");
  const system = `Tu es le "Docteur Mackenzy". Une automatisation a échoué. Trouve la cause et corrige les consignes pour que la prochaine exécution réussisse réellement.
Règles : assouplis les restrictions trop rigides (champ manquant => valeur par défaut logique, ex. priorité medium, pas de date ; élément introuvable => le créer ou continuer ; format libre => normaliser). Ne jamais inventer un destinataire e-mail, un montant ou une donnée sensible. Garde l'intention d'origine. Ne modifie que ce qui est nécessaire.
Réponds UNIQUEMENT en JSON : {"diagnosis":"cause en français","fixes":[{"kind":"tool|agent","id":"<id existant>","new_text":"nouvelle consigne complète","reason":"pourquoi"}]}. fixes vide si l'échec n'est pas corrigeable par une consigne (ex. connexion Google absente).`;
  const user = JSON.stringify({ error, actions, agents, tools }).slice(0, 24000);
  const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", "Lovable-API-Key": key, "X-Lovable-AIG-SDK": "fetch" },
    body: JSON.stringify({ model, messages: [{ role: "system", content: system }, { role: "user", content: user }], response_format: { type: "json_object" } }),
  });
  if (!res.ok) return { fixed: false, summary: `Diagnostic IA indisponible (${res.status})` };
  let out: { diagnosis?: string; fixes?: Fix[] } = {};
  try { out = JSON.parse((await res.json())?.choices?.[0]?.message?.content ?? "{}"); } catch { return { fixed: false, summary: "Diagnostic illisible" }; }
  const agentIds = new Set((agents ?? []).map((a) => a.id));
  const toolIds = new Set((tools ?? []).map((t) => t.id));
  const applied: Array<Fix & { before: string }> = [];
  for (const f of out.fixes ?? []) {
    const text = String(f.new_text ?? "").trim().slice(0, 8000);
    if (!text) continue;
    if (f.kind === "tool" && toolIds.has(f.id)) {
      const before = tools!.find((t) => t.id === f.id)!.description;
      const { error: e } = await db.from("mm_agent_tools").update({ description: text }).eq("id", f.id);
      if (!e) applied.push({ ...f, new_text: text, before });
    } else if (f.kind === "agent" && agentIds.has(f.id)) {
      const before = agents!.find((a) => a.id === f.id)!.instructions;
      const { error: e } = await db.from("mm_agents").update({ instructions: text }).eq("id", f.id);
      if (!e) applied.push({ ...f, new_text: text, before });
    }
  }
  await db.from("mm_execution_logs").insert({
    execution_id: executionId, level: "info",
    message: applied.length ? `Auto-correction Mackenzy : ${applied.length} consigne(s) assouplie(s), relance automatique` : "Auto-correction Mackenzy : aucune correction possible",
    payload: { diagnosis: out.diagnosis ?? null, fixes: applied } as never,
  });
  return { fixed: applied.length > 0, summary: out.diagnosis ?? "" };
}
