import { yx } from "@/yxel/lib/db";
import { queryOptions } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

export interface BrandKit {
  id: string;
  name: string;
  logo_url: string | null;
  colors: string[];
  fonts: { heading: string; body: string };
  tone: string | null;
}

/** brand_kits / parent_design_id are newer than the generated types file. */
export const db = supabase as unknown as SupabaseClient;

export function toBrandKit(r: Record<string, unknown>): BrandKit {
  const colors = Array.isArray(r["colors"]) ? (r["colors"] as unknown[]).filter((c): c is string => typeof c === "string").slice(0, 5) : [];
  const f = (r["fonts"] ?? {}) as Record<string, unknown>;
  return {
    id: String(r["id"]),
    name: typeof r["name"] === "string" ? r["name"] : "Mon Kit de Marque",
    logo_url: typeof r["logo_url"] === "string" ? r["logo_url"] : null,
    colors,
    fonts: { heading: typeof f["heading"] === "string" ? f["heading"] : "Inter", body: typeof f["body"] === "string" ? f["body"] : "Inter" },
    tone: typeof r["tone"] === "string" ? r["tone"] : null,
  };
}

export const brandKitQuery = () =>
  queryOptions({
    queryKey: ["brand-kit"],
    queryFn: async (): Promise<BrandKit | null> => {
      const { data, error } = await yx(db).from("yx_brand_kits").select("*").eq("is_default", true).order("updated_at", { ascending: false }).limit(1).maybeSingle();
      if (error) throw error;
      return data ? toBrandKit(data as Record<string, unknown>) : null;
    },
  });

/** Text block injected into every design-generation prompt. */
export function brandPromptBlock(kit: BrandKit | null): string {
  if (!kit) return "";
  return [
    `CHARTE DE MARQUE ACTIVE « ${kit.name} » (à respecter sauf demande contraire explicite) :`,
    kit.colors.length ? `- Palette : ${kit.colors.join(", ")}` : "",
    `- Typographies : titres en ${kit.fonts.heading}, textes en ${kit.fonts.body}`,
    kit.tone ? `- Ton de marque : ${kit.tone}` : "",
    kit.logo_url ? `- Logo disponible (image, src à recopier tel quel si un logo est pertinent) : ${kit.logo_url}` : "",
  ].filter(Boolean).join("\n");
}

/** Dominant colors of an image, computed locally (no AI cost). */
export async function extractPalette(src: string, count = 5): Promise<string[]> {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = src;
  await img.decode();
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return [];
  ctx.drawImage(img, 0, 0, size, size);
  const { data } = ctx.getImageData(0, 0, size, size);
  const buckets = new Map<string, { n: number; r: number; g: number; b: number }>();
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b, a] = [data[i]!, data[i + 1]!, data[i + 2]!, data[i + 3]!];
    if (a < 128) continue;
    if (r > 245 && g > 245 && b > 245) continue; // skip white paper
    const key = `${r >> 5}-${g >> 5}-${b >> 5}`;
    const cur = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    cur.n++; cur.r += r; cur.g += g; cur.b += b;
    buckets.set(key, cur);
  }
  const hex = (v: number) => Math.round(v).toString(16).padStart(2, "0");
  return [...buckets.values()].sort((a, b) => b.n - a.n).slice(0, count)
    .map((c) => `#${hex(c.r / c.n)}${hex(c.g / c.n)}${hex(c.b / c.n)}`);
}
