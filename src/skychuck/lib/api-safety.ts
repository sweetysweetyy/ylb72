import { z } from "zod";

export const apiEndpointSchema = z.string().trim().min(1).max(2048).refine(value =>
  value.startsWith("/") && !value.startsWith("//") && !/[\\\r\n#]/.test(value)
  && !value.split(/[/?]/).some(part => {
    try { return [".", ".."].includes(decodeURIComponent(part)); } catch { return true; }
  }), "Utilisez un chemin relatif /v1/ressources, sans domaine ni traversée de dossiers.");

export function publicApiBase(value: string): string {
  const url = new URL(value);
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const v4 = host.split(".").map(Number);
  const [a, b] = v4;
  const localV4 = v4.length === 4 && v4.every(n => Number.isInteger(n) && n >= 0 && n <= 255)
    && (a === 0 || a === 10 || a === 127 || a === 169 && b === 254 || a === 172 && b !== undefined && b >= 16 && b <= 31 || a === 192 && b === 168 || a !== undefined && a >= 224 || a === 100 && b !== undefined && b >= 64 && b <= 127);
  // Only DNS public names or public IPv4; block IPv6 to avoid mapped/private-address variants.
  if (url.protocol !== "https:" || url.username || url.password || url.hash || url.search
    || localV4 || host.includes(":") || !host.includes(".") || /(^|\.)(localhost|local|internal|test|invalid)$/.test(host)
    || url.port && url.port !== "443") throw new Error("L’application doit utiliser une adresse HTTPS publique sans identifiants.");
  return url.toString().replace(/\/+$/, "");
}

export function redactApiResult(value: unknown, secret: string): unknown {
  if (typeof value === "string") {
    let text = value;
    for (const token of [secret, secret ? btoa(secret) : "", secret ? `Basic ${btoa(secret)}` : ""]) {
      if (token) text = text.split(token).join("[masqué]");
    }
    return text;
  }
  if (Array.isArray(value)) return value.map(item => redactApiResult(item, secret));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key,
    /authorization|api[_-]?key|token|password|secret|cookie/i.test(key) ? "[masqué]" : redactApiResult(item, secret)]));
  return value;
}