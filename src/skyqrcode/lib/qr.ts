import QRCode from "qrcode";

/** Normalise une saisie en URL http(s) valide, ou renvoie null. */
export function normalizeUrl(input: string): string | null {
  const raw = input.trim();
  if (!raw || raw.length > 2048 || /\s/.test(raw)) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const u = new URL(withScheme);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (!u.hostname.includes(".") && u.hostname !== "localhost") return null;
    return u.pathname === "/" && !u.search && !u.hash ? withScheme.replace(/\/+$/, "") : withScheme;
  } catch {
    return null;
  }
}

function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** « Aujourd'hui · 14:28 », « Hier · 16:12 » ou « 12 nov. 2024 ». */
export function formatQrDate(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  const time = d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  if (sameDay(d, now)) return `Aujourd'hui · ${time}`;
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (sameDay(d, y)) return `Hier · ${time}`;
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
}

export async function qrSvg(url: string, margin = 0): Promise<string> {
  return QRCode.toString(url, { type: "svg", margin, errorCorrectionLevel: "M", color: { dark: "#0b0b0f", light: "#ffffff00" } });
}

export async function qrPngDataUrl(url: string): Promise<string> {
  return QRCode.toDataURL(url, { width: 1024, margin: 2, errorCorrectionLevel: "M" });
}

export function fileNameFor(url: string) {
  try {
    return `qr-${new URL(url).hostname.replace(/^www\./, "")}.png`;
  } catch {
    return "qr-code.png";
  }
}

export const PUBLIC_ORIGIN = "https://project--c4bddf67-84bf-4b15-9d4c-40fd1998a95d.lovable.app";

/** Adresse publique servant aux liens de suivi (jamais celle de l'aperçu privé). */
export function publicOrigin(): string {
  if (typeof window === "undefined") return PUBLIC_ORIGIN;
  const h = window.location.hostname;
  if (h === "localhost" || h.startsWith("id-preview--") || h.endsWith("-dev.lovable.app") || h.includes("lovableproject.com")) return PUBLIC_ORIGIN;
  return window.location.origin;
}

/** Contenu réellement encodé dans le QR Code. */
export function qrContent(item: { url: string; slug: string; dynamic: boolean }, origin: string = publicOrigin()): string {
  return item.dynamic ? `${origin}/api/public/skyqrcode/r/${item.slug}` : item.url;
}
