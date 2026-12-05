import Papa from "papaparse";

export interface Contact { email: string; nom: string; prenom: string; champs: Record<string, string> }
export const BASE_FIELDS = ["EMAIL", "NOM", "PRENOM"];
const emailPattern = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/;
export function fieldKey(value: string): string {
  const key = value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  if (["MAIL", "E_MAIL", "EMAIL_ADDRESS", "ADRESSE_EMAIL", "COURRIEL"].includes(key)) return "EMAIL";
  if (["LAST_NAME", "LASTNAME", "SURNAME", "NOM_DE_FAMILLE"].includes(key)) return "NOM";
  if (["FIRST_NAME", "FIRSTNAME", "GIVEN_NAME"].includes(key)) return "PRENOM";
  return /^[A-Z]/.test(key) ? key : `CHAMP_${key}`;
}
export function normalizeContacts(input: unknown): Contact[] {
  if (!Array.isArray(input)) return [];
  return mergeContacts(input.flatMap((item): Contact[] => {
    if (!item || typeof item !== "object") return [];
    const row = item as Record<string, unknown>;
    const email = typeof row["email"] === "string" ? row["email"].trim().toLowerCase() : "";
    if (!emailPattern.test(email)) return [];
    const champs: Record<string, string> = {};
    const nested = row["champs"];
    for (const [k, v] of Object.entries(row)) if (typeof v === "string") champs[fieldKey(k)] = v;
    if (nested && typeof nested === "object") for (const [k, v] of Object.entries(nested)) if (typeof v === "string") champs[fieldKey(k)] = v;
    return [{ email, nom: champs["NOM"] ?? "", prenom: champs["PRENOM"] ?? "", champs }];
  }));
}
export function mergeContacts(contacts: Contact[]): Contact[] {
  const map = new Map<string, Contact>();
  for (const c of contacts) {
    const old = map.get(c.email);
    const champs = { ...old?.champs, ...Object.fromEntries(Object.entries(c.champs).filter(([, v]) => v.trim())) };
    map.set(c.email, { email: c.email, nom: c.nom || old?.nom || "", prenom: c.prenom || old?.prenom || "", champs });
  }
  return [...map.values()];
}
export function importContacts(csv: string): { contacts: Contact[]; fields: string[]; invalid: number; duplicates: number } {
  const parsed = Papa.parse<string[]>(csv.replace(/^\uFEFF/, ""), { skipEmptyLines: "greedy" });
  if (parsed.errors.some((e) => e.type === "Quotes" || e.type === "Delimiter")) throw new Error("Le fichier CSV est illisible : vérifiez les séparateurs et les guillemets.");
  const first = parsed.data[0];
  if (!first) throw new Error("Le fichier est vide.");
  const hasHeader = !first.some((cell) => emailPattern.test(cell.trim()));
  const headers = hasHeader ? first.map(fieldKey) : first.map((_, i) => `CHAMP_${i + 1}`);
  if (new Set(headers).size !== headers.length) throw new Error("Plusieurs colonnes ont le même nom : renommez-les avant l’import.");
  const contacts: Contact[] = [];
  let invalid = 0;
  for (const row of hasHeader ? parsed.data.slice(1) : parsed.data) {
    const champs: Record<string, string> = {};
    row.forEach((v, i) => { const key = headers[i]; if (key) champs[key] = v.trim(); });
    const emails = row.flatMap((cell) => (cell.match(/[^\s,;<>"()]+@[^\s,;<>"()]+/g) ?? []).map((s) => s.toLowerCase()).filter((s) => emailPattern.test(s) && s.length <= 254));
    if (!emails.length) { invalid++; continue; }
    for (const email of emails) contacts.push({ email, nom: champs["NOM"] ?? "", prenom: champs["PRENOM"] ?? "", champs });
  }
  const unique = mergeContacts(contacts);
  if (!unique.length) throw new Error("Aucune adresse email valide détectée.");
  return { contacts: unique, fields: [...new Set([...BASE_FIELDS, ...headers])], invalid, duplicates: contacts.length - unique.length };
}
export function contactValues(c: Contact): Record<string, string> { return { ...c.champs, EMAIL: c.email, NOM: c.nom, PRENOM: c.prenom }; }
export function dynamicFields(contacts: Contact[], content = ""): string[] {
  return [...new Set([...BASE_FIELDS, ...contacts.flatMap((c) => Object.keys(c.champs)), ...usedFields(content)])];
}
export function usedFields(content: string): string[] {
  return [...new Set([...content.matchAll(/\{([A-Z][A-Z0-9_]*)\}/g)].flatMap((m) => m[1] ? [m[1]] : []))];
}
export function missingFields(content: string, contacts: Contact[]): string[] {
  return usedFields(content).filter((key) => contacts.some((c) => !(contactValues(c)[key] ?? "").trim()));
}
export function escapeHtml(value: string): string { return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;"); }
export function personalize(content: string, contact: Contact | undefined, html = false): string {
  if (!contact) return content;
  const values = contactValues(contact);
  return content.replace(/\{([A-Z][A-Z0-9_]*)\}/g, (_, key: string) => html ? escapeHtml(values[key] ?? "") : values[key] ?? "");
}
export function campaignHtml(base: string, subject: string, preheader: string): string {
  return base.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(subject)}</title>`)
    .replace(/<div data-campaign-preheader="true"[\s\S]*?<\/div>/i, "")
    .replace(/(<body[^>]*>)/i, `$1<div data-campaign-preheader="true" style="display:none;max-height:0;overflow:hidden">${escapeHtml(preheader)}</div>`);
}
export function mailgunPersonalization(subject: string, html: string, contacts: Contact[]) {
  const fields = usedFields(`${subject}\n${html}`);
  const substitute = (value: string, htmlMode: boolean) => value.replace(/\{([A-Z][A-Z0-9_]*)\}/g, (_, key: string) => `%recipient.${htmlMode ? "HTML_" : "TEXT_"}${key}%`);
  const variables = Object.fromEntries(contacts.map((c) => {
    const values = contactValues(c);
    return [c.email, Object.fromEntries(fields.flatMap((key) => [[`TEXT_${key}`, values[key] ?? ""], [`HTML_${key}`, escapeHtml(values[key] ?? "")]]))];
  }));
  return { subject: substitute(subject, false), html: substitute(html, true), variables };
}