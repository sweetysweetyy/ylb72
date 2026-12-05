import type { DesignDoc, DesignElement } from "./design-types";

export type RGB = [number, number, number];

/** Parses #rgb, #rrggbb, rgb()/rgba(); for gradients the first color found is used. */
export function parseColor(input: string | undefined): RGB | null {
  if (!input) return null;
  const hex = input.match(/#([0-9a-f]{6}|[0-9a-f]{3})\b/i)?.[1];
  if (hex) {
    const full = hex.length === 3 ? hex.split("").map((c) => c + c).join("") : hex;
    return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as RGB;
  }
  const rgb = input.match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  const named: Record<string, RGB> = { white: [255, 255, 255], black: [0, 0, 0] };
  return named[input.trim().toLowerCase()] ?? null;
}

function channel(v: number): number {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function luminance([r, g, b]: RGB): number {
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** WCAG 2.x contrast ratio, from 1 to 21. */
export function contrastRatio(a: RGB, b: RGB): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

export type ContrastLevel = "AAA" | "AA" | "AA grand texte" | "Insuffisant";

/** Large text = ≥ 24px, or ≥ 18.66px bold (WCAG definition). */
export function contrastLevel(ratio: number, fontSize: number, fontWeight = 400): ContrastLevel {
  const large = fontSize >= 24 || (fontSize >= 18.66 && fontWeight >= 700);
  if (ratio >= 7 || (large && ratio >= 4.5)) return "AAA";
  if (ratio >= 4.5) return "AA";
  if (large && ratio >= 3) return "AA grand texte";
  return "Insuffisant";
}

/** Color shown behind a text element: its own fill, else the topmost solid shape under it, else the page. */
export function backgroundBehind(doc: DesignDoc, el: DesignElement): RGB | null {
  const own = parseColor(el.fill);
  if (own) return own;
  const idx = doc.elements.findIndex((e) => e.id === el.id);
  const cx = el.x + el.w / 2, cy = el.y + el.h / 2;
  for (let i = idx - 1; i >= 0; i--) {
    const e = doc.elements[i];
    if (!e || e.hidden || e.type === "text" || e.type === "image") continue;
    if (cx >= e.x && cx <= e.x + e.w && cy >= e.y && cy <= e.y + e.h) {
      const c = parseColor(e.fill);
      if (c) return c;
    }
  }
  return parseColor(doc.background);
}
