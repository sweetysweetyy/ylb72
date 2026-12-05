export type Swatch = { name: string; hex: string; role: string; usage: string };
export type Font = { family: string; weights: string; usage: string };

export type BrandKit = {
  name: string;
  tagline: string;
  analysis: {
    sector: string;
    audience: string;
    positioning: string;
    promise: string;
    values: string[];
    personality: string[];
    keywords: string[];
  };
  logo: {
    concept: string;
    svg_primary: string;
    svg_mark: string;
    clear_space: string;
    min_size: string;
  };
  palette: Swatch[];
  typography: { heading: Font; body: Font; scale: string[] };
  voice: { tone: string; do: string[]; dont: string[]; sample_lines: string[] };
  imagery: { style: string; mood_prompt: string; image_url: string };
};

export type RefineTarget = "all" | "logo" | "palette" | "typography" | "voice" | "analysis" | "imagery";

export const TARGET_LABELS: Record<RefineTarget, string> = {
  all: "Tout le kit",
  logo: "Logo",
  palette: "Couleurs",
  typography: "Typographie",
  voice: "Ton de voix",
  analysis: "Stratégie",
  imagery: "Univers visuel",
};

export function googleFontsHref(kit: BrandKit | null | undefined) {
  if (!kit) return null;
  const fams = [kit.typography.heading.family, kit.typography.body.family]
    .filter(Boolean)
    .map((f) => `family=${encodeURIComponent(f).replace(/%20/g, "+")}:wght@300;400;500;600;700`);
  return `https://fonts.googleapis.com/css2?${fams.join("&")}&display=swap`;
}