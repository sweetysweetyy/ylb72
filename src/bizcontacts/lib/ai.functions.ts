import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type ScannedCard = {
  first_name: string;
  last_name: string;
  title: string;
  company: string;
  email: string;
  phone: string;
  website: string;
  location: string;
  linkedin: string;
};

const FIELDS = ["first_name", "last_name", "title", "company", "email", "phone", "website", "location", "linkedin"] as const;

export const scanBusinessCard = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { image: string }) => {
    if (typeof input?.image !== "string" || !input.image.startsWith("data:image/")) throw new Error("Image invalide");
    if (input.image.length > 8_000_000) throw new Error("Image trop lourde");
    return input;
  })
  .handler(async ({ data, context }): Promise<ScannedCard> => {
    const { resolveAppAiModel } = await import("@/lib/ai-models.server");
    const model = await resolveAppAiModel(context.supabase, context.userId, "bizcontacts");
    const { generateChatCompletion } = await import("@lovable.dev/ai-gateway");
    const res = await generateChatCompletion({
      model: model as "openai/gpt-6-astra",
      messages: [
        {
          role: "system",
          content:
            "Tu extrais les coordonnées d'une carte de visite photographiée. Réponds en JSON. Laisse une chaîne vide pour toute information absente. Formate les numéros au format international si le pays est évident.",
        },
        {
          role: "user",
          content: [
            { type: "text", text: "Extrais les informations de cette carte de visite." },
            { type: "image_url", image_url: { url: data.image } },
          ],
        },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "business_card",
          strict: true,
          schema: {
            type: "object",
            additionalProperties: false,
            required: [...FIELDS],
            properties: Object.fromEntries(FIELDS.map((f) => [f, { type: "string" }])),
          },
        },
      },
    });
    const text = res.choices?.[0]?.message?.content;
    if (typeof text !== "string" || !text) throw new Error("Aucune information lisible sur cette image.");
    const parsed = JSON.parse(text) as Partial<ScannedCard>;
    const out = {} as ScannedCard;
    for (const f of FIELDS) out[f] = typeof parsed[f] === "string" ? parsed[f]!.trim() : "";
    return out;
  });

export const transcribeMemo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: FormData) => {
    if (!(input instanceof FormData)) throw new Error("Requête invalide");
    const file = input.get("audio");
    if (!(file instanceof Blob) || file.size === 0) throw new Error("Enregistrement vide");
    if (file.size > 20_000_000) throw new Error("Enregistrement trop long");
    return { file };
  })
  .handler(async ({ data }) => {
    const { transcribeAudio } = await import("@lovable.dev/ai-gateway");
    const res = await transcribeAudio({ model: "openai/gpt-4o-transcribe", file: data.file, language: "fr" });
    const text = typeof res === "string" ? res : (res as { text?: string }).text ?? "";
    return { text: text.trim() };
  });
