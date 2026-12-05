/** Retouch studio models offered to the user (image-edit surface). */
export const RETOUCH_MODELS = [
  { id: "pro", model: "openai/gpt-image-2.5-sunburst", label: "Pro — détaillé" },
  { id: "fast", model: "openai/gpt-image-2.5-flare", label: "Rapide — léger" },
] as const;
export type RetouchModelId = (typeof RETOUCH_MODELS)[number]["id"];
export const RETOUCH_MODEL_IDS = ["pro", "fast"] as const;

const TARGET_PIXELS = 1536 * 1024;
const MIN_PIXELS = 655_360;
const MAX_PIXELS = 8_294_400;
const MAX_EDGE = 3840;
const MAX_RATIO = 3;

/**
 * Size sent to the image-edit model: keeps the design's aspect ratio (clamped to 3:1),
 * edges are multiples of 16 within the model limits, about 1.5 MP.
 */
export function aiEditSize(width: number, height: number): { w: number; h: number } {
  let r = width / height;
  r = Math.min(MAX_RATIO, Math.max(1 / MAX_RATIO, r));
  let h = Math.sqrt(TARGET_PIXELS / r);
  let w = h * r;
  const fit = Math.min(1, MAX_EDGE / w, MAX_EDGE / h);
  w *= fit; h *= fit;
  let W = Math.max(16, Math.round(w / 16) * 16);
  let H = Math.max(16, Math.round(h / 16) * 16);
  while (W * H < MIN_PIXELS) { W += 16; H = Math.max(16, Math.round(W / r / 16) * 16); }
  while (W * H > MAX_PIXELS) { W -= 16; H = Math.max(16, Math.round(W / r / 16) * 16); }
  return { w: W, h: H };
}
