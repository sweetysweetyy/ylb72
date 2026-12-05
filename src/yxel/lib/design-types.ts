export type ElementType = "rect" | "ellipse" | "text" | "image";

export interface DesignElement {
  id: string;
  name?: string;
  locked?: boolean;
  hidden?: boolean;
  type: ElementType;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation?: number;
  opacity?: number;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  radius?: number;
  shadow?: string;
  text?: string;
  fontSize?: number;
  fontFamily?: string;
  fontWeight?: number;
  color?: string;
  align?: "left" | "center" | "right";
  lineHeight?: number;
  letterSpacing?: number;
  italic?: boolean;
  uppercase?: boolean;
  /** image only: public URL of the picture */
  src?: string;
  /** image only: how the picture fills its box */
  fit?: "contain" | "cover";
}

export interface DesignPage {
  id: string;
  background: string;
  elements: DesignElement[];
}

/** `background`/`elements` always mirror the active page; `pages` holds every page (the active slot may be stale until flushed). */
export interface DesignDoc {
  width: number;
  height: number;
  background: string;
  elements: DesignElement[];
  pages?: DesignPage[];
  activePage?: number;
}

export interface Region {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Format {
  id: string;
  label: string;
  group: string;
  width: number;
  height: number;
}

export const FORMATS: Format[] = [
  { id: "ig-post", label: "Post Instagram", group: "Réseaux sociaux", width: 1080, height: 1080 },
  { id: "ig-portrait", label: "Post portrait", group: "Réseaux sociaux", width: 1080, height: 1350 },
  { id: "story", label: "Story / Reel", group: "Réseaux sociaux", width: 1080, height: 1920 },
  { id: "yt-thumb", label: "Miniature YouTube", group: "Vidéo", width: 1280, height: 720 },
  { id: "linkedin", label: "Post LinkedIn", group: "Réseaux sociaux", width: 1200, height: 627 },
  { id: "presentation", label: "Présentation 16:9", group: "Business", width: 1920, height: 1080 },
  { id: "a4", label: "Affiche A4", group: "Impression", width: 2480, height: 3508 },
  { id: "flyer", label: "Flyer A5", group: "Impression", width: 1748, height: 2480 },
  { id: "card", label: "Carte de visite", group: "Impression", width: 1050, height: 600 },
  { id: "logo", label: "Logo", group: "Marque", width: 1000, height: 1000 },
];

export const FONTS = [
  "Inter",
  "Inter Tight",
  "Montserrat",
  "Poppins",
  "Space Grotesk",
  "DM Sans",
  "Playfair Display",
  "DM Serif Display",
  "Instrument Serif",
  "Bebas Neue",
  "Archivo Black",
  "Caveat",
];

const TYPES: ElementType[] = ["rect", "ellipse", "text", "image"];

function num(v: unknown, fallback: number): number {
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}
function optNum(v: unknown): number | undefined {
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}
function optStr(v: unknown): string | undefined {
  return typeof v === "string" && v.length > 0 ? v.slice(0, 4000) : undefined;
}

/** Turns untrusted (AI or stored) data into valid elements, dropping anything malformed. */
export function sanitizeElements(raw: unknown): DesignElement[] {
  if (!Array.isArray(raw)) return [];
  const out: DesignElement[] = [];
  const seen = new Set<string>();
  raw.forEach((item: unknown, i) => {
    if (!item || typeof item !== "object") return;
    const r = item as Record<string, unknown>;
    const type = r["type"];
    if (typeof type !== "string" || !TYPES.includes(type as ElementType)) return;
    let id = typeof r["id"] === "string" && r["id"] ? (r["id"] as string) : `el-${i}`;
    while (seen.has(id)) id = `${id}-${i}`;
    seen.add(id);
    const el: DesignElement = {
      id,
      type: type as ElementType,
      x: num(r["x"], 0),
      y: num(r["y"], 0),
      w: Math.max(1, num(r["w"], 100)),
      h: Math.max(1, num(r["h"], 100)),
    };
    const numKeys = ["rotation", "opacity", "strokeWidth", "radius", "fontSize", "fontWeight", "lineHeight", "letterSpacing"] as const;
    for (const k of numKeys) {
      const v = optNum(r[k]);
      if (v !== undefined) el[k] = v;
    }
    const strKeys = ["name", "fill", "stroke", "shadow", "text", "fontFamily", "color"] as const;
    for (const k of strKeys) {
      const v = optStr(r[k]);
      if (v !== undefined) el[k] = v;
    }
    if (type === "image") {
      const src = r["src"];
      if (typeof src !== "string" || !/^https:\/\//.test(src)) return;
      el.src = src.slice(0, 2000);
      if (r["fit"] === "cover") el.fit = "cover";
    }
    const align = r["align"];
    if (align === "left" || align === "center" || align === "right") el.align = align;
    if (r["locked"] === true) el.locked = true;
    if (r["hidden"] === true) el.hidden = true;
    if (r["italic"] === true) el.italic = true;
    if (r["uppercase"] === true) el.uppercase = true;
    out.push(el);
  });
  return out;
}

/** Elements touched by a mask region (any overlap with their bounding box). */
export function elementsInRegion(elements: DesignElement[], region: Region): DesignElement[] {
  return elements.filter(
    (e) =>
      !e.locked && !e.hidden &&
      e.x < region.x + region.w &&
      e.x + e.w > region.x &&
      e.y < region.y + region.h &&
      e.y + e.h > region.y,
  );
}

/** Locked and hidden layers cannot be edited on the canvas. */
export function canEditElement(element: DesignElement): boolean {
  return !element.locked && !element.hidden;
}

export function hitTestElement(elements: DesignElement[], x: number, y: number): DesignElement | undefined {
  return [...elements].reverse().find((e) => canEditElement(e) && x >= e.x && x <= e.x + e.w && y >= e.y && y <= e.y + e.h);
}

/** Enforce protection outside the prompt: AI cannot alter protected or out-of-mask layers. */
export function mergeAIElements(original: DesignElement[], proposed: DesignElement[], regionIds?: string[]): DesignElement[] {
  const targeted = regionIds ? new Set(regionIds) : null;
  const protectedLayer = (e: DesignElement) => !canEditElement(e) || (targeted !== null && !targeted.has(e.id));
  const metadata = (e: DesignElement) => {
    const old = original.find((o) => o.id === e.id);
    if (!old) return { ...e, locked: false, hidden: false };
    return { ...e, ...(old.name ? { name: old.name } : {}), locked: old.locked ?? false, hidden: old.hidden ?? false };
  };
  if (!original.some(protectedLayer) && targeted === null) return proposed.map(metadata);
  const byId = new Map(proposed.map((e) => [e.id, e]));
  const existing = original.flatMap((e) => {
    if (protectedLayer(e)) return [e];
    const replacement = byId.get(e.id);
    return replacement ? [metadata(replacement)] : [];
  });
  const ids = new Set(original.map((e) => e.id));
  return [...existing, ...proposed.filter((e) => !ids.has(e.id)).map(metadata)];
}

/** Stored pages, or a single page built from the legacy background/elements. */
export function sanitizePages(raw: unknown, background: string, elements: DesignElement[]): DesignPage[] {
  const pages: DesignPage[] = [];
  if (Array.isArray(raw)) {
    raw.forEach((p: unknown, i) => {
      if (!p || typeof p !== "object") return;
      const r = p as Record<string, unknown>;
      pages.push({
        id: typeof r["id"] === "string" && r["id"] ? (r["id"] as string) : `page-${i}`,
        background: typeof r["background"] === "string" ? (r["background"] as string) : "#ffffff",
        elements: sanitizeElements(r["elements"]),
      });
    });
  }
  return pages.length ? pages : [{ id: "page-1", background, elements }];
}

/** All pages with the active one updated from the doc's live background/elements. */
export function flushPages(doc: DesignDoc): DesignPage[] {
  const pages = doc.pages?.length ? doc.pages : [{ id: "page-1", background: doc.background, elements: doc.elements }];
  const i = Math.min(Math.max(doc.activePage ?? 0, 0), pages.length - 1);
  return pages.map((p, j) => (j === i ? { ...p, background: doc.background, elements: doc.elements } : p));
}

export function goToPage(doc: DesignDoc, index: number, pages = flushPages(doc)): DesignDoc {
  const i = Math.min(Math.max(index, 0), pages.length - 1);
  const p = pages[i]!;
  return { ...doc, pages, activePage: i, background: p.background, elements: p.elements };
}

/** Inserts `page` right after the active page and switches to it. */
export function insertPageAfter(doc: DesignDoc, page: DesignPage): DesignDoc {
  const pages = flushPages(doc);
  const at = Math.min(doc.activePage ?? 0, pages.length - 1) + 1;
  return goToPage(doc, at, [...pages.slice(0, at), page, ...pages.slice(at)]);
}

export function removeActivePage(doc: DesignDoc): DesignDoc {
  const pages = flushPages(doc);
  if (pages.length <= 1) return doc;
  const i = Math.min(doc.activePage ?? 0, pages.length - 1);
  return goToPage(doc, Math.max(0, i - 1), pages.filter((_, j) => j !== i));
}

export function moveActivePage(doc: DesignDoc, dir: 1 | -1): DesignDoc {
  const pages = flushPages(doc);
  const i = Math.min(doc.activePage ?? 0, pages.length - 1);
  const j = i + dir;
  if (j < 0 || j >= pages.length) return doc;
  const next = [...pages];
  [next[i], next[j]] = [next[j]!, next[i]!];
  return goToPage(doc, j, next);
}

/** Copy of the page where only `targetId` gets `src`; every other element is kept identical. */
export function pageWithReplacedImage(page: DesignPage, targetId: string | null, src: string, newId: string, pageId: string, w: number, h: number): DesignPage {
  const elements = targetId
    ? page.elements.map((e) => (e.id === targetId ? { ...e, src } : { ...e }))
    : [{ id: newId, name: "Image retouchée", type: "image" as const, src, fit: "cover" as const, x: 0, y: 0, w, h }, ...page.elements.map((e) => ({ ...e }))];
  return { id: pageId, background: page.background, elements };
}
