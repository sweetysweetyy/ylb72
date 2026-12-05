import { importContacts, type Contact } from "./campaign-contacts";

export interface ContactRow { id: string; email: string; prenom: string | null; nom: string | null; entreprise: string | null; champs: unknown; created_at: string }
export interface ContactInput { email: string; prenom: string; nom: string; entreprise: string; champs: Record<string, string> }
const COMPANY_KEYS = ["ENTREPRISE", "COMPANY", "SOCIETE", "ORGANISATION", "ORGANIZATION", "COMPANY_NAME", "RAISON_SOCIALE"];
const RESERVED = new Set(["EMAIL", "NOM", "PRENOM", ...COMPANY_KEYS]);

/** Tolerant CSV import: only a valid email is required; missing fields stay empty. */
export function parseContactsCsv(csv: string): { contacts: ContactInput[]; invalid: number; duplicates: number } {
  const res = importContacts(csv);
  return { invalid: res.invalid, duplicates: res.duplicates, contacts: res.contacts.map((c) => {
    const entreprise = COMPANY_KEYS.map((k) => c.champs[k]?.trim()).find(Boolean) ?? "";
    const champs = Object.fromEntries(Object.entries(c.champs).filter(([k, v]) => !RESERVED.has(k) && v.trim()));
    return { email: c.email, prenom: c.prenom.trim(), nom: c.nom.trim(), entreprise, champs };
  }) };
}
export function rowChamps(row: Pick<ContactRow, "champs">): Record<string, string> {
  const out: Record<string, string> = {};
  if (row.champs && typeof row.champs === "object") for (const [k, v] of Object.entries(row.champs)) if (typeof v === "string") out[k] = v;
  return out;
}
/** Converts a saved contact into the campaign format, exposing {ENTREPRISE} as a dynamic field. */
export function toCampaignContact(row: Pick<ContactRow, "email" | "prenom" | "nom" | "entreprise" | "champs">): Contact {
  return { email: row.email, nom: row.nom ?? "", prenom: row.prenom ?? "", champs: { ...rowChamps(row), NOM: row.nom ?? "", PRENOM: row.prenom ?? "", ENTREPRISE: row.entreprise ?? "" } };
}
/** Fills only empty values on existing contacts; never erases what was already known. */
export function mergeContactInput(old: ContactInput | undefined, next: ContactInput): ContactInput {
  if (!old) return next;
  const champs = { ...next.champs, ...Object.fromEntries(Object.entries(old.champs).filter(([, v]) => v.trim())) };
  return { email: old.email, prenom: old.prenom || next.prenom, nom: old.nom || next.nom, entreprise: old.entreprise || next.entreprise, champs };
}

