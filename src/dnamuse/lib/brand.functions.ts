import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { dna } from "./db";
import type { BrandKit, RefineTarget } from "./kit";

const str = { type: "string" };
const strArr = { type: "array", items: str };
const obj = (props: Record<string, unknown>) => ({
  type: "object",
  additionalProperties: false,
  properties: props,
  required: Object.keys(props),
});
const font = obj({ family: str, weights: str, usage: str });

const KIT_SCHEMA = obj({
  name: str,
  tagline: str,
  analysis: obj({
    sector: str, audience: str, positioning: str, promise: str,
    values: strArr, personality: strArr, keywords: strArr,
  }),
  logo: obj({ concept: str, svg_primary: str, svg_mark: str, clear_space: str, min_size: str }),
  palette: { type: "array", items: obj({ name: str, hex: str, role: str, usage: str }) },
  typography: obj({ heading: font, body: font, scale: strArr }),
  voice: obj({ tone: str, do: strArr, dont: strArr, sample_lines: strArr }),
  imagery: obj({ style: str, mood_prompt: str, image_url: str }),
});

const SYSTEM = `Tu es un directeur artistique senior et stratège de marque. Tu produis des identités visuelles complètes, cohérentes et réellement utilisables.
Règles :
- Analyse minutieusement la demande : secteur, cible, positionnement, promesse, valeurs, personnalité.
- Réponds en français (sauf le nom de marque si demandé autrement).
- LOGO : écris du SVG pur, valide, autonome, avec xmlns="http://www.w3.org/2000/svg" et un viewBox. Aucune image raster, aucun script, aucune police externe : le texte du logotype doit être dessiné en <path> OU utiliser <text> avec font-family générique (sans-serif/serif) et les couleurs exactes de la palette. svg_primary = logo complet horizontal (viewBox ~ "0 0 480 160"). svg_mark = symbole seul carré (viewBox "0 0 160 160"). Formes géométriques soignées, simples, mémorables, scalables. Fond transparent.
- PALETTE : 5 à 6 couleurs en hex #RRGGBB, rôles : Primaire, Secondaire, Accent, Neutre foncé, Neutre clair (+ éventuel Support). Contrastes accessibles.
- TYPOGRAPHIE : uniquement des familles Google Fonts existantes (nom exact). scale = 5 entrées type "H1 — 56px / 1.05".
- VOIX : 4 "do", 4 "dont", 3 phrases d'exemple.
- IMAGERY : mood_prompt en anglais, décrivant une photo/moodboard de marque sans texte. image_url : renvoie la valeur actuelle fournie, sinon "".
- Valeurs et personnalité : 4 à 5 éléments chacun ; keywords : 6 mots.`;

async function loadBrand(supabase: unknown, id: string) {
  const { data, error } = await dna(supabase).from("dna_brands").select("*").eq("id", id).single();
  if (error || !data) throw new Error("Marque introuvable");
  return data;
}

async function callKit(supabase: unknown, userId: string, user: string) {
  const { resolveAppAiModel } = await import("@/lib/ai-models.server");
  const model = await resolveAppAiModel(supabase, userId, "dnamuse");
  const { callLunaJSON } = await import("./ai.server");
  return callLunaJSON<BrandKit>(SYSTEM, user, "brand_kit", KIT_SCHEMA, model);
}

export async function generateKitCore(supabase: unknown, userId: string, brandId: string, brief: string) {
  await loadBrand(supabase, brandId);
  const kit = await callKit(
    supabase,
    userId,
    `Description de la marque par l'utilisateur :\n"""${brief}"""\n\nConstruis le kit d'identité visuelle complet.`,
  );
  kit.imagery.image_url = "";
  const { error } = await dna(supabase)
    .from("dna_brands")
    .update({ kit, brief, name: kit.name || "Marque" })
    .eq("id", brandId);
  if (error) throw new Error(error.message);
  return kit;
}

export async function refineKitCore(
  supabase: unknown,
  userId: string,
  brandId: string,
  target: RefineTarget,
  instruction: string,
) {
  const brand = await loadBrand(supabase, brandId);
  if (!brand.kit) throw new Error("Générez d'abord le kit.");
  const scope =
    target === "all"
      ? "Applique la modification à l'ensemble du kit en gardant la cohérence."
      : `Modifie UNIQUEMENT la section "${target}". Recopie toutes les autres sections À L'IDENTIQUE (même texte, même SVG, mêmes hex). Si la palette change et que le logo utilise ses couleurs, n'y touche que si la section ciblée est "palette" ou "logo".`;
  const kit = await callKit(
    supabase,
    userId,
    `Brief initial : """${brand.brief}"""\n\nKit actuel (JSON) :\n${JSON.stringify(brand.kit)}\n\nDemande de modification : """${instruction}"""\n${scope}`,
  );
  kit.imagery.image_url = brand.kit.imagery.image_url;
  const { error } = await dna(supabase)
    .from("dna_brands")
    .update({ kit, name: kit.name || brand.name })
    .eq("id", brandId);
  if (error) throw new Error(error.message);
  return kit;
}

export async function generateMoodCore(supabase: unknown, userId: string, brandId: string) {
  const brand = await loadBrand(supabase, brandId);
  if (!brand.kit) throw new Error("Générez d'abord le kit.");
  const { generateImageB64 } = await import("./ai.server");
  const colors = brand.kit.palette.map((p) => p.hex).join(", ");
  const b64 = await generateImageB64(
    `${brand.kit.imagery.mood_prompt}. Brand moodboard photograph, color palette ${colors}, ${brand.kit.imagery.style}. No text, no letters, no logos.`,
  );
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const path = `${userId}/${brandId}/mood-${Date.now()}.jpg`;
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const up = await supabaseAdmin.storage.from("dnamuse-assets").upload(path, bytes, { contentType: "image/jpeg" });
  if (up.error) throw new Error(up.error.message);
  const signed = await supabaseAdmin.storage.from("dnamuse-assets").createSignedUrl(path, 60 * 60 * 24 * 365);
  if (signed.error) throw new Error(signed.error.message);
  const kit = { ...brand.kit, imagery: { ...brand.kit.imagery, image_url: signed.data.signedUrl } };
  const { error } = await dna(supabase).from("dna_brands").update({ kit }).eq("id", brandId);
  if (error) throw new Error(error.message);
  return signed.data.signedUrl;
}

export const generateKit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ brandId: z.string().uuid(), brief: z.string().min(5).max(4000) }).parse(d))
  .handler(async ({ data, context }) => {
    await generateKitCore(context.supabase, context.userId, data.brandId, data.brief);
    return { ok: true };
  });

const TARGETS = ["all", "logo", "palette", "typography", "voice", "analysis", "imagery"] as const;

export const refineKit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ brandId: z.string().uuid(), target: z.enum(TARGETS), instruction: z.string().min(2).max(2000) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await refineKitCore(context.supabase, context.userId, data.brandId, data.target, data.instruction);
    return { ok: true };
  });

export const generateMood = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ brandId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await generateMoodCore(context.supabase, context.userId, data.brandId);
    return { ok: true };
  });