import { yx } from "@/yxel/lib/db";
import { editImage, generateChatCompletion, generateImage, GatewayError, PaymentRequiredError, RateLimitError } from "@lovable.dev/ai-gateway";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { AIModelId } from "./ai-models";
import type { RetouchModelId } from "./retouch";
import { brandPromptBlock, toBrandKit, type BrandKit } from "./brand";
import { FONTS, mergeAIElements, sanitizeElements, type DesignDoc, type DesignElement, type Region } from "./design-types";

export interface DesignAIResult {
  ok: boolean;
  message: string;
  background?: string;
  elements?: DesignElement[];
}

const MAX_IMAGES = 3;
const SYSTEM = `Tu es un directeur artistique et designer graphique de très haut niveau, intégré à un outil de création (alternative à Canva).
Tu reçois l'état complet d'un design (dimensions en pixels, fond, éléments) et une demande. Analyse attentivement l'intention, puis produis le design final COMPLET.

Modèle d'élément (coordonnées absolues en px, origine en haut à gauche) :
{ "id": string, "type": "rect"|"ellipse"|"text"|"image", "x", "y", "w", "h",
  "rotation"?: degrés, "opacity"?: 0-1,
  "fill"?: couleur CSS ou dégradé CSS (ex "linear-gradient(135deg,#ff7a59,#ffb199)") — fond du rect/ellipse/zone texte,
  "stroke"?: couleur, "strokeWidth"?: px, "radius"?: px (rect), "shadow"?: box-shadow CSS,
  texte uniquement: "text", "fontSize" px, "fontFamily" (parmi: ${FONTS.join(", ")}), "fontWeight" 100-900, "color", "align" left|center|right, "lineHeight" (multiplicateur), "letterSpacing" (em), "italic", "uppercase" }
  image uniquement: pour une NOUVELLE illustration, donne "imagePrompt" (description en anglais d'un visuel isolé : objet 3D, sticker, icône en relief, produit, personnage… sur fond transparent, sans texte) au lieu de "src" ; pour une image existante, recopie son "src" tel quel. "fit": "contain"|"cover", "radius"?.
Utilise des images (maximum ${MAX_IMAGES} nouvelles par demande) quand un visuel réaliste ou 3D apporte de la valeur (miniatures YouTube, flyers, bannières, cartes) ; les formes et textes restent pour la mise en page.
L'ordre du tableau = ordre d'empilement (le premier est au fond).

Règles de qualité :
- Composition professionnelle : grille, marges généreuses (≥ 6% de la largeur), hiérarchie typographique nette, contraste lisible, palette cohérente de 2-4 couleurs.
- Les tailles de police doivent être proportionnelles au format (titre souvent 7-14% de la largeur).
- Les boîtes de texte doivent être assez grandes pour contenir le texte (h ≈ nbLignes × fontSize × lineHeight).
- Tout reste à l'intérieur du canevas sauf effet volontaire de débordement décoratif.
- Utilise formes, dégradés et typographie pour créer de vraies illustrations décoratives (blobs, cercles, bandes, cadres, badges).
- Ne modifie ni ne supprime les éléments locked=true ou hidden=true.
- Conserve les ids des éléments que tu gardes. Écris les textes dans la langue de l'utilisateur.
- Si une ZONE MASQUÉE est fournie, modifie UNIQUEMENT les éléments de cette zone (listés) selon la demande, et laisse tous les autres strictement identiques.
- Si un ÉLÉMENT CIBLÉ est fourni (targetElementId), modifie UNIQUEMENT cet élément précis en conservant son id, et interdis toute altération, suppression ou ajout d'autres éléments du canvas.

Réponds UNIQUEMENT en JSON : { "message": "phrase courte en français décrivant ce que tu as fait", "background": "couleur ou dégradé CSS", "elements": [ ... ] }`;

const BUCKET = "yxel-assets";
function sizeFor(w: number, h: number): "1024x1024" | "1536x1024" | "1024x1536" {
  const r = w / h;
  return r > 1.25 ? "1536x1024" : r < 0.8 ? "1024x1536" : "1024x1024";
}

/** Authenticated callers only; validate storage before spending on generation. */
async function generateStoredImage(prompt: string, w: number, h: number, userId: string): Promise<string> {
  const { error: bucketError } = await supabaseAdmin.storage.getBucket(BUCKET);
  if (bucketError) throw new Error("Le stockage des images est indisponible.");
  const res = await generateImage({
    model: "openai/gpt-image-2",
    prompt: `${prompt}. Isolated subject, transparent background, no text. Respect the requested illustration style.`,
    size: sizeFor(w, h),
    background: "transparent",
    output_format: "png",
    n: 1,
  });
  const b64 = res.data?.[0]?.b64_json;
  if (!b64) throw new Error("L’IA n’a pas fourni d’image.");
  const path = `${userId}/${crypto.randomUUID()}.png`;
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const { error } = await supabaseAdmin.storage.from(BUCKET).upload(path, bytes, { contentType: "image/png" });
  if (error) throw new Error("L’image n’a pas pu être enregistrée.");
  return supabaseAdmin.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

async function createImage(prompt: string, w: number, h: number, userId: string): Promise<string | null> {
  try { return await generateStoredImage(prompt, w, h, userId); }
  catch (error) { console.error("image generation failed", error); return null; }
}

export async function runImageAI(prompt: string, userId: string): Promise<{ ok: true; src: string } | { ok: false; message: string }> {
  try { return { ok: true, src: await generateStoredImage(prompt, 1024, 1024, userId) }; }
  catch (error) {
    console.error("isolated image AI failed", error);
    if (error instanceof PaymentRequiredError) return { ok: false, message: "Crédits IA épuisés. Ajoutez des crédits pour continuer." };
    if (error instanceof RateLimitError) return { ok: false, message: "Trop de demandes. Patientez avant de réessayer." };
    if (error instanceof GatewayError) return { ok: false, message: "L’image n’a pas pu être générée. Votre description est conservée." };
    return { ok: false, message: "La génération ou l’enregistrement de l’image a échoué. Votre description est conservée." };
  }
}

/** Replaces each new image's imagePrompt with a generated picture URL. */
async function fillImages(raw: unknown, userId: string): Promise<unknown> {
  if (!Array.isArray(raw)) return raw;
  let count = 0;
  return Promise.all(
    raw.map(async (item: unknown) => {
      if (!item || typeof item !== "object") return item;
      const r = item as Record<string, unknown>;
      if (r["type"] !== "image" || typeof r["src"] === "string" || typeof r["imagePrompt"] !== "string") return item;
      if (count++ >= MAX_IMAGES) return null;
      const w = typeof r["w"] === "number" ? r["w"] : 512;
      const h = typeof r["h"] === "number" ? r["h"] : 512;
      const src = await createImage(String(r["imagePrompt"]).slice(0, 1000), w, h, userId);
      return src ? { ...r, src } : null;
    }),
  );
}

type ChatBody = {
  messages: Array<{ role: "system" | "user"; content: string }>;
  response_format: { type: "json_object" };
};

/** One caller per picker model so each keeps its own typed request contract. */
const CALLERS: Record<AIModelId, (b: ChatBody) => Promise<unknown>> = {
  "openai/gpt-6-astra": (b) => generateChatCompletion({ model: "openai/gpt-6-astra", ...b }),
  "openai/gpt-5.6-sol": (b) => generateChatCompletion({ model: "openai/gpt-5.6-sol", ...b }),
  "openai/gpt-5.6-terra": (b) => generateChatCompletion({ model: "openai/gpt-5.6-terra", ...b }),
  "openai/gpt-5.6-luna": (b) => generateChatCompletion({ model: "openai/gpt-5.6-luna", ...b }),
  "openai/gpt-5.5": (b) => generateChatCompletion({ model: "openai/gpt-5.5", ...b }),
  "openai/gpt-5.4": (b) => generateChatCompletion({ model: "openai/gpt-5.4", ...b }),
  "openai/chat-latest": (b) => generateChatCompletion({ model: "openai/chat-latest", ...b }),
  "openai/gpt-5.4-mini": (b) => generateChatCompletion({ model: "openai/gpt-5.4-mini", ...b }),
  "google/gemini-3.1-pro-preview": (b) => generateChatCompletion({ model: "google/gemini-3.1-pro-preview", ...b }),
  "google/gemini-3.8-flash": (b) => generateChatCompletion({ model: "google/gemini-3.8-flash", ...b }),
  "google/gemini-3-flash-preview": (b) => generateChatCompletion({ model: "google/gemini-3-flash-preview", ...b }),
  "google/gemini-3.1-flash-lite": (b) => generateChatCompletion({ model: "google/gemini-3.1-flash-lite", ...b }),
};

async function chatJSON(model: AIModelId, user: string, system = SYSTEM): Promise<unknown> {
  const res = await CALLERS[model]({
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    response_format: { type: "json_object" },
  });
  const choices = (res as { choices?: Array<{ message?: { content?: unknown } }> }).choices;
  return choices?.[0]?.message?.content;
}

export async function runDesignAI(input: {
  prompt: string;
  doc: DesignDoc;
  region?: Region | undefined;
  regionIds?: string[] | undefined;
  targetElementId?: string | undefined;
  model: AIModelId;
  userId: string;
}): Promise<DesignAIResult> {
  const { prompt, doc, region, regionIds, targetElementId, model, userId } = input;
  const scopeInstruction = targetElementId
    ? `ÉLÉMENT CIBLÉ STRICT : "${targetElementId}". Modifie UNIQUEMENT cet élément précis et laisse tous les autres éléments et le fond strictement identiques.`
    : region
      ? `ZONE MASQUÉE : x=${Math.round(region.x)}, y=${Math.round(region.y)}, w=${Math.round(region.w)}, h=${Math.round(region.h)}. Éléments concernés : ${JSON.stringify(regionIds ?? [])}. Si aucun élément n'est concerné et que la demande est d'ajouter quelque chose, place-le dans cette zone.`
      : "Aucune zone masquée : tu peux modifier tout le design.";
  const restrictedIds = targetElementId ? [targetElementId] : region ? regionIds ?? [] : undefined;
  const brand = brandPromptBlock(await loadBrandKit(userId));
  const user = [
    `Canevas : ${doc.width}×${doc.height}px. Fond actuel : ${doc.background}.`,
    brand,
    `Éléments actuels (JSON) : ${JSON.stringify(doc.elements)}`,
    scopeInstruction,
    `Demande de l'utilisateur : """${prompt}"""`,
    "Réponds en JSON.",
  ].join("\n\n");

  try {
    const raw = await chatJSON(model, user);
    const text = typeof raw === "string" ? raw : "";
    const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
    const parsed = JSON.parse(json) as Record<string, unknown>;
    if (!Array.isArray(parsed["elements"])) throw new Error("Missing design elements");
    const proposed = sanitizeElements(await fillImages(parsed["elements"], userId));
    const filteredProposed = targetElementId ? proposed.filter((e) => e.id === targetElementId) : proposed;
    const elements = mergeAIElements(doc.elements, filteredProposed, restrictedIds);
    const message = typeof parsed["message"] === "string" ? parsed["message"] : "Design mis à jour.";
    const bg = parsed["background"];
    return {
      ok: true,
      message,
      elements,
      ...(region || targetElementId ? { background: doc.background } : typeof bg === "string" && bg ? { background: bg } : {}),
    };
  } catch (err) {
    console.error("design AI failed", err);
    if (err instanceof PaymentRequiredError)
      return { ok: false, message: "Crédits IA épuisés. Ajoutez des crédits à votre espace de travail pour continuer." };
    if (err instanceof RateLimitError)
      return { ok: false, message: "Trop de demandes en même temps. Patientez quelques secondes puis réessayez." };
    if (err instanceof GatewayError)
      return { ok: false, message: "L'IA n'a pas pu répondre. Réessayez dans un instant." };
    return { ok: false, message: "La réponse de l'IA était inutilisable. Reformulez ou réessayez." };
  }
}

function dataUrlToBlob(dataUrl: string): Blob {
  const base64 = dataUrl.includes(",") ? dataUrl.split(",")[1] ?? "" : dataUrl;
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  return new Blob([bytes], { type: "image/png" });
}

export async function runInpaintAI(
  input: { prompt: string; imageBase64: string; maskBase64: string; width: number; height: number; model: RetouchModelId },
): Promise<{ ok: true; src: string } | { ok: false; message: string }> {
  if (input.model === "fast") return { ok: false, message: "Le modèle de retouche rapide n’est plus disponible sur Lovable AI. Sélectionnez le mode qualité pour continuer." };
  try {
    // The client already resized image and mask to a valid size keeping the design ratio.
    const common = {
      image: dataUrlToBlob(input.imageBase64),
      mask: dataUrlToBlob(input.maskBase64),
      prompt: `${input.prompt}. Only change the masked area; keep everything else identical (text, layout, colors, lighting).`,
      size: `${input.width}x${input.height}`,
      output_format: "png" as const,
      n: 1,
    };
    const res = await editImage({ model: "openai/gpt-image-2", quality: "high", ...common });
    const b64 = res.data?.[0]?.b64_json;
    if (!b64) throw new Error("L’IA n’a pas retourné d’image retouchée.");
    // Nothing is stored here: intermediate results stay in the browser until the user validates.
    return { ok: true, src: `data:image/png;base64,${b64}` };
  } catch (error) {
    console.error("inpaint AI failed", error);
    if (error instanceof PaymentRequiredError) return { ok: false, message: "Crédits IA épuisés. Ajoutez des crédits pour continuer." };
    if (error instanceof RateLimitError) return { ok: false, message: "Trop de demandes. Patientez avant de réessayer." };
    if (error instanceof GatewayError) return { ok: false, message: "La retouche IA a échoué. Réessayez dans un instant." };
    return { ok: false, message: "La retouche IA a échoué." };
  }
}

/** Stores the final validated retouch once (no intermediate files). */
export async function saveRetouchImage(imageBase64: string, userId: string): Promise<{ ok: true; src: string } | { ok: false; message: string }> {
  try {
    const path = `${userId}/retouch-${crypto.randomUUID()}.png`;
    const { error } = await supabaseAdmin.storage.from(BUCKET).upload(path, dataUrlToBlob(imageBase64), { contentType: "image/png" });
    if (error) throw error;
    return { ok: true, src: supabaseAdmin.storage.from(BUCKET).getPublicUrl(path).data.publicUrl };
  } catch (error) {
    console.error("retouch save failed", error);
    return { ok: false, message: "L’image retouchée n’a pas pu être enregistrée." };
  }
}

/** The user's default brand kit, injected automatically into generation prompts. */
async function loadBrandKit(userId: string): Promise<BrandKit | null> {
  const admin = supabaseAdmin as unknown as SupabaseClient;
  const { data, error } = await yx(admin).from("yx_brand_kits").select("*").eq("user_id", userId).eq("is_default", true)
    .order("updated_at", { ascending: false }).limit(1).maybeSingle();
  if (error) { console.error("brand kit load failed", error); return null; }
  return data ? toBrandKit(data as Record<string, unknown>) : null;
}

export const COPY_FRAMEWORKS = {
  aida: "AIDA (Attention, Intérêt, Désir, Action) condensé en un texte court",
  pas: "PAS (Problème, Agitation, Solution) condensé en un texte court",
  hook: "accroche percutante (hook) qui arrête le scroll",
  cta: "bouton d'appel à l'action (CTA) de 2 à 5 mots",
} as const;
export type CopyFramework = keyof typeof COPY_FRAMEWORKS;

const COPY_SYSTEM = `Tu es un copywriter senior spécialisé en conversion. Tu réécris le texte d'un élément d'un visuel marketing.
Contraintes : textes courts adaptés à un visuel (pas de paragraphes), même langue que le texte d'origine, aucune invention de chiffres ou de promesses non présentes dans le contexte.
Réponds UNIQUEMENT en JSON : { "variants": ["...", "...", "..."] } avec exactement 3 variantes.`;

export async function runCopywriting(input: { text: string; framework: CopyFramework; context: string[]; model: AIModelId; userId: string }):
  Promise<{ ok: true; variants: string[] } | { ok: false; message: string }> {
  const kit = await loadBrandKit(input.userId);
  const user = [
    `Format demandé : ${COPY_FRAMEWORKS[input.framework]}.`,
    kit?.tone ? `Ton de marque : ${kit.tone}.` : "",
    input.context.length ? `Autres textes du visuel (contexte) : ${JSON.stringify(input.context)}` : "",
    `Texte à réécrire : """${input.text}"""`,
    "Réponds en JSON.",
  ].filter(Boolean).join("\n\n");
  try {
    const raw = await chatJSON(input.model, user, COPY_SYSTEM);
    const text = typeof raw === "string" ? raw : "";
    const parsed = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)) as { variants?: unknown };
    const variants = Array.isArray(parsed.variants) ? parsed.variants.filter((v): v is string => typeof v === "string" && v.trim().length > 0).map((v) => v.slice(0, 600)).slice(0, 3) : [];
    if (!variants.length) throw new Error("no variants");
    return { ok: true, variants };
  } catch (err) {
    console.error("copywriting AI failed", err);
    if (err instanceof PaymentRequiredError) return { ok: false, message: "Crédits IA épuisés. Ajoutez des crédits pour continuer." };
    if (err instanceof RateLimitError) return { ok: false, message: "Trop de demandes. Patientez avant de réessayer." };
    return { ok: false, message: "Les propositions n'ont pas pu être générées. Réessayez." };
  }
}

export const PRODUCT_SCENES = {
  cutout: "",
  marble: "on a polished white marble surface in a bright minimalist studio, soft diffused light",
  neon: "on a glossy dark podium lit by pink and blue neon lights, futuristic mood",
  outdoor: "outdoors in warm natural sunlight, soft bokeh greenery background",
  wood: "on a light Scandinavian oak table, clean Nordic interior, soft window light",
} as const;
export type ProductScene = keyof typeof PRODUCT_SCENES;

export async function runProductStudio(input: { imageBase64: string; scene: ProductScene }, userId: string):
  Promise<{ ok: true; src: string } | { ok: false; message: string }> {
  try {
    const { error: bucketError } = await supabaseAdmin.storage.getBucket(BUCKET);
    if (bucketError) throw new Error("Le stockage des images est indisponible.");
    const cutout = input.scene === "cutout";
    const prompt = cutout
      ? "Remove the background completely. Keep the product exactly identical (shape, colors, labels, text). Transparent background, clean edges."
      : `Keep the product exactly identical (shape, colors, labels, text) and place it ${PRODUCT_SCENES[input.scene]}. Add realistic contact shadows and subtle reflections under the product. Professional e-commerce photography.`;
    const res = await editImage({
      model: "openai/gpt-image-2",
      image: dataUrlToBlob(input.imageBase64),
      prompt,
      size: "1024x1024",
      output_format: "png",
      ...(cutout ? { background: "transparent" as const } : {}),
      n: 1,
    });
    const b64 = res.data?.[0]?.b64_json;
    if (!b64) throw new Error("no image");
    const path = `${userId}/product-${crypto.randomUUID()}.png`;
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const { error } = await supabaseAdmin.storage.from(BUCKET).upload(path, bytes, { contentType: "image/png" });
    if (error) throw new Error("upload failed");
    return { ok: true, src: supabaseAdmin.storage.from(BUCKET).getPublicUrl(path).data.publicUrl };
  } catch (error) {
    console.error("product studio AI failed", error);
    if (error instanceof PaymentRequiredError) return { ok: false, message: "Crédits IA épuisés. Ajoutez des crédits pour continuer." };
    if (error instanceof RateLimitError) return { ok: false, message: "Trop de demandes. Patientez avant de réessayer." };
    return { ok: false, message: "Le traitement de la photo produit a échoué. Réessayez." };
  }
}
