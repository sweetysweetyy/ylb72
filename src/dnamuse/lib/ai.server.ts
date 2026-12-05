const GATEWAY = "https://ai.gateway.lovable.dev/v1";
const DEFAULT_TEXT_MODEL = "openai/gpt-5.6-luna";
const IMAGE_MODEL = "google/gemini-3.1-flash-lite-image";

function key() {
  const k = process.env["LOVABLE_API_KEY"];
  if (!k) throw new Error("LOVABLE_API_KEY manquante");
  return k;
}

async function gatewayError(res: Response): Promise<never> {
  const text = await res.text().catch(() => "");
  if (res.status === 429) throw new Error("Trop de requêtes, réessayez dans un instant.");
  if (res.status === 402) throw new Error("Crédits IA épuisés. Ajoutez des crédits à votre espace de travail.");
  let msg = text;
  try { msg = JSON.parse(text)?.error?.message ?? text; } catch { /* keep */ }
  throw new Error(`Erreur IA (${res.status}) : ${String(msg).slice(0, 300)}`);
}

export async function callLunaJSON<T>(
  system: string,
  user: string,
  schemaName: string,
  schema: object,
  model: string = DEFAULT_TEXT_MODEL,
): Promise<T> {
  const res = await fetch(`${GATEWAY}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key()}`, "Content-Type": "application/json", "X-Lovable-AIG-SDK": "fetch" },
    body: JSON.stringify({
      model,
      reasoning_effort: "none",
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      response_format: { type: "json_schema", json_schema: { name: schemaName, strict: true, schema } },
    }),
  });
  if (!res.ok) await gatewayError(res);
  const data = await res.json();
  const choice = data?.choices?.[0];
  if (choice?.message?.refusal) throw new Error("La demande a été refusée par le modèle.");
  const content = choice?.message?.content;
  if (!content) throw new Error("Réponse IA vide.");
  return JSON.parse(content) as T;
}

export async function generateImageB64(prompt: string): Promise<string> {
  const res = await fetch(`${GATEWAY}/images/generations`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key()}`, "Content-Type": "application/json", "X-Lovable-AIG-SDK": "fetch" },
    body: JSON.stringify({ model: IMAGE_MODEL, prompt }),
  });
  if (!res.ok) await gatewayError(res);
  const data = await res.json();
  const b64 = data?.data?.[0]?.b64_json;
  if (!b64) throw new Error("Aucune image générée.");
  return b64;
}