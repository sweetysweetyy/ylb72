import { canEditElement, type DesignDoc, type DesignElement } from "./design-types";

const isBackdrop = (e: DesignElement, doc: DesignDoc) => e.w * e.h >= doc.width * doc.height * 0.85;

/** Lines needed for a text at a given size inside a box width (average glyph ≈ 0.55em). */
export function estimateLines(text: string, fontSize: number, boxWidth: number): number {
  const perLine = Math.max(1, Math.floor(boxWidth / (fontSize * 0.55)));
  return text.split("\n").reduce((n, line) => n + Math.max(1, Math.ceil(line.length / perLine)), 0);
}

/** Shrinks/grows the font so the text fits its box, and sets the box height to the text height. */
export function fitText(el: DesignElement, doc: DesignDoc): DesignElement {
  if (el.type !== "text" || !el.text) return el;
  const minFs = Math.max(8, doc.width * 0.02);
  const maxFs = doc.width * 0.14;
  const lh = el.lineHeight ?? 1.2;
  let fs = Math.min(maxFs, Math.max(minFs, el.fontSize ?? 32));
  const maxH = doc.height * 0.45;
  while (fs > minFs && estimateLines(el.text, fs, el.w) * fs * lh > maxH) fs *= 0.92;
  const h = Math.ceil(estimateLines(el.text, fs, el.w) * fs * lh);
  return { ...el, fontSize: Math.round(fs), h };
}

function snap(value: number, targets: number[], tolerance: number): number {
  let best = value;
  let dist = tolerance;
  for (const t of targets) if (Math.abs(value - t) < dist) { dist = Math.abs(value - t); best = t; }
  return best;
}

/**
 * "Magic Rebalance": fits texts, keeps everything inside safe margins and snaps
 * element centres to the rule-of-thirds / centre lines. Content is never changed.
 */
export function rebalance(doc: DesignDoc): DesignDoc {
  const m = Math.round(Math.min(doc.width, doc.height) * 0.06);
  const xs = [doc.width / 3, doc.width / 2, (doc.width * 2) / 3];
  const ys = [doc.height / 3, doc.height / 2, (doc.height * 2) / 3];
  const tolX = doc.width * 0.07, tolY = doc.height * 0.07;
  const elements = doc.elements.map((orig) => {
    if (!canEditElement(orig) || isBackdrop(orig, doc)) return orig;
    let el = { ...orig };
    const maxW = doc.width - 2 * m, maxH = doc.height - 2 * m;
    if (el.w > maxW || el.h > maxH) {
      const s = Math.min(maxW / el.w, maxH / el.h);
      if (el.type === "text") el.w = maxW;
      else { el.w *= s; el.h *= s; }
    }
    el = fitText(el, doc);
    const cx = snap(el.x + el.w / 2, xs, tolX);
    const cy = snap(el.y + el.h / 2, ys, tolY);
    el.x = Math.min(Math.max(m, cx - el.w / 2), doc.width - m - el.w);
    el.y = Math.min(Math.max(m, cy - el.h / 2), doc.height - m - el.h);
    return { ...el, x: Math.round(el.x), y: Math.round(el.y), w: Math.round(el.w), h: Math.round(el.h) };
  });
  return { ...doc, elements: resolveTextOverlaps(elements, doc, m) };
}

/** Pushes overlapping text blocks down so they never cover each other. */
function resolveTextOverlaps(elements: DesignElement[], doc: DesignDoc, m: number): DesignElement[] {
  const texts = elements.filter((e) => e.type === "text" && canEditElement(e)).sort((a, b) => a.y - b.y);
  const gap = Math.round(m * 0.4);
  for (let i = 1; i < texts.length; i++) {
    const a = texts[i - 1]!, b = texts[i]!;
    const overlapX = a.x < b.x + b.w && a.x + a.w > b.x;
    if (overlapX && b.y < a.y + a.h + gap) b.y = Math.min(a.y + a.h + gap, doc.height - m - b.h);
  }
  const moved = new Map(texts.map((t) => [t.id, t]));
  return elements.map((e) => moved.get(e.id) ?? e);
}

/** Re-lays a design on a new canvas size without distorting images or cropping texts. */
export function reformat(doc: DesignDoc, width: number, height: number): DesignDoc {
  const s = Math.min(width / doc.width, height / doc.height);
  const cover = Math.max(width / doc.width, height / doc.height);
  const target: DesignDoc = { width, height, background: doc.background, elements: [] };
  target.elements = doc.elements.map((e) => {
    if (isBackdrop(e, doc)) {
      const w = e.w * cover, h = e.h * cover;
      return { ...e, w: Math.round(w), h: Math.round(h), x: Math.round((width - w) / 2), y: Math.round((height - h) / 2) };
    }
    const cx = ((e.x + e.w / 2) / doc.width) * width;
    const cy = ((e.y + e.h / 2) / doc.height) * height;
    const w = e.type === "text" ? Math.min(width * 0.88, (e.w / doc.width) * width) : e.w * s;
    const h = e.h * s;
    return {
      ...e,
      w: Math.round(w), h: Math.round(h), x: Math.round(cx - w / 2), y: Math.round(cy - h / 2),
      ...(e.fontSize ? { fontSize: Math.round(e.fontSize * s) } : {}),
      ...(e.radius ? { radius: Math.round(e.radius * s) } : {}),
      ...(e.strokeWidth ? { strokeWidth: Math.max(1, Math.round(e.strokeWidth * s)) } : {}),
    };
  });
  return rebalance(target);
}
