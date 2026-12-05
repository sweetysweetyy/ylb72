import { cleanEmailSection, EMAIL_RESPONSIVE_CSS } from "./email-html";
// Legacy blocks remain readable; HTML sections allow unrestricted layout composition.
export const BLOCK_TYPES = ["header", "heading", "text", "image", "button", "divider", "spacer", "footer", "html"] as const;
export type BlockType = (typeof BLOCK_TYPES)[number];
export type Align = "left" | "center" | "right";

export interface Block {
  id: string;
  type: BlockType;
  text: string;
  url: string;
  imageUrl: string;
  align: Align;
  bgColor: string;
  textColor: string;
  fontSize: number;
  padding: number;
  html?: string;
}

export interface EmailDesign {
  backgroundColor: string;
  contentBackground: string;
  fontFamily: string;
  accentColor: string;
  blocks: Block[];
}

export const BLOCK_LABELS: Record<BlockType, string> = {
  header: "En-tête",
  heading: "Titre",
  text: "Paragraphe",
  image: "Image",
  button: "Bouton",
  divider: "Séparateur",
  spacer: "Espace",
  footer: "Pied de page",
  html: "Section",
};

export const FONT_OPTIONS = [
  "Arial, Helvetica, sans-serif",
  "Georgia, 'Times New Roman', serif",
  "'Trebuchet MS', Tahoma, sans-serif",
  "Verdana, Geneva, sans-serif",
  "'Courier New', monospace",
] as const;

export const emptyDesign = (): EmailDesign => ({
  backgroundColor: "#f4f1ec",
  contentBackground: "#ffffff",
  fontFamily: FONT_OPTIONS[0],
  accentColor: "#e4572e",
  blocks: [],
});

export function newBlock(type: BlockType): Block {
  const base: Block = {
    id: Math.random().toString(36).slice(2, 10),
    type,
    text: "",
    url: "",
    imageUrl: "",
    align: "left",
    bgColor: "",
    textColor: "#1f1f1f",
    fontSize: 16,
    padding: 16,
  };
  switch (type) {
    case "header": return { ...base, text: "Votre marque", align: "center", bgColor: "#1f1f1f", textColor: "#ffffff", fontSize: 22, padding: 24 };
    case "heading": return { ...base, text: "Un titre accrocheur", fontSize: 28 };
    case "text": return { ...base, text: "Votre message ici." };
    case "image": return { ...base, imageUrl: "https://placehold.co/600x280/png?text=Image", text: "Image", padding: 0 };
    case "button": return { ...base, text: "Découvrir", url: "https://", align: "center", textColor: "#ffffff" };
    case "divider": return { ...base, textColor: "#e5e0d8", padding: 8 };
    case "spacer": return { ...base, padding: 24 };
    case "footer": return { ...base, text: "Vous recevez cet email car vous êtes inscrit.", align: "center", textColor: "#8a8a8a", fontSize: 12 };
    case "html": return { ...base, html: "", padding: 0 };
  }
}

/** Coerces untrusted JSON (AI output, DB rows) into a valid design. */
export function normalizeDesign(input: unknown): EmailDesign {
  const d = emptyDesign();
  if (!input || typeof input !== "object") return d;
  const o = input as Record<string, unknown>;
  const str = (v: unknown, f: string) => (typeof v === "string" ? v : f);
  const num = (v: unknown, f: number) => (typeof v === "number" && Number.isFinite(v) ? v : f);
  const blocks = Array.isArray(o["blocks"]) ? o["blocks"] : [];
  return {
    backgroundColor: str(o["backgroundColor"], d.backgroundColor),
    contentBackground: str(o["contentBackground"], d.contentBackground),
    fontFamily: str(o["fontFamily"], d.fontFamily),
    accentColor: str(o["accentColor"], d.accentColor),
    blocks: blocks.flatMap((b): Block[] => {
      if (!b || typeof b !== "object") return [];
      const r = b as Record<string, unknown>;
      const type = BLOCK_TYPES.find((t) => t === r["type"]);
      if (!type) return [];
      const def = newBlock(type);
      const align = (["left", "center", "right"] as const).find((a) => a === r["align"]) ?? def.align;
      return [{
        id: str(r["id"], def.id) || def.id,
        type,
        text: str(r["text"], def.text),
        url: str(r["url"], def.url),
        imageUrl: str(r["imageUrl"], def.imageUrl),
        align,
        bgColor: str(r["bgColor"], def.bgColor),
        textColor: str(r["textColor"], def.textColor),
        fontSize: Math.min(64, Math.max(10, num(r["fontSize"], def.fontSize))),
        padding: Math.min(80, Math.max(0, num(r["padding"], def.padding))),
        ...(type === "html" ? { html: cleanEmailSection(str(r["html"], "")) } : {}),
      }];
    }),
  };
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const safeUrl = (u: string) => (/^(https?:|mailto:)/i.test(u.trim()) ? u.trim() : "#");
const color = (c: string, f: string) => (/^#[0-9a-f]{3,8}$/i.test(c.trim()) ? c.trim() : f);

export function blockHtml(b: Block, d: EmailDesign): string {
  const pad = `${b.padding}px 32px`;
  const txt = esc(b.text).replace(/\n/g, "<br>");
  const fg = color(b.textColor, "#1f1f1f");
  const bg = color(b.bgColor, "transparent");
  switch (b.type) {
    case "html": return `<tr><td>${cleanEmailSection(b.html ?? "")}</td></tr>`;
    case "header":
    case "heading":
    case "text":
    case "footer": {
      const weight = b.type === "header" || b.type === "heading" ? "bold" : "normal";
      return `<tr><td style="padding:${pad};background:${bg};color:${fg};font-size:${b.fontSize}px;line-height:1.5;font-weight:${weight};text-align:${b.align};font-family:${esc(d.fontFamily)}">${txt}</td></tr>`;
    }
    case "image":
      return `<tr><td style="padding:${b.padding}px 0;text-align:center;background:${bg}"><img src="${esc(safeUrl(b.imageUrl))}" alt="${esc(b.text)}" width="600" style="display:block;width:100%;max-width:600px;height:auto;border:0"></td></tr>`;
    case "button": {
      const btnBg = color(b.bgColor, color(d.accentColor, "#e4572e"));
      return `<tr><td style="padding:${pad};text-align:${b.align}"><a href="${esc(safeUrl(b.url))}" target="_blank" style="display:inline-block;background:${btnBg};color:${fg};text-decoration:none;font-weight:bold;font-size:${b.fontSize}px;padding:14px 28px;border-radius:6px;font-family:${esc(d.fontFamily)}">${txt}</a></td></tr>`;
    }
    case "divider":
      return `<tr><td style="padding:${pad}"><hr style="border:0;border-top:1px solid ${fg};margin:0"></td></tr>`;
    case "spacer":
      return `<tr><td style="height:${b.padding}px;line-height:${b.padding}px;font-size:0">&nbsp;</td></tr>`;
  }
}

export function renderEmailHtml(design: EmailDesign, opts: { preheader?: string; title?: string } = {}): string {
  const d = design;
  const pre = opts.preheader
    ? `<div style="display:none;max-height:0;overflow:hidden">${esc(opts.preheader)}</div>`
    : "";
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(opts.title ?? "")}</title><style>${EMAIL_RESPONSIVE_CSS}</style></head><body style="margin:0;padding:0;background:${color(d.backgroundColor, "#f4f1ec")}">${pre}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${color(d.backgroundColor, "#f4f1ec")}"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:${color(d.contentBackground, "#ffffff")};border-radius:8px;overflow:hidden">${d.blocks.map((b) => blockHtml(b, d)).join("")}</table></td></tr></table></body></html>`;
}

export function parseEmails(raw: string): { valid: string[]; invalid: string[] } {
  const parts = raw.split(/[\s,;]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);
  const re = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const valid = new Set<string>();
  const invalid: string[] = [];
  for (const p of parts) (re.test(p) && p.length <= 254 ? valid.add(p) : invalid.push(p));
  return { valid: [...valid], invalid };
}
