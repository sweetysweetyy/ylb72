import type { DesignDoc } from "./design-types";

/** Minimal CSV parser: quotes, escaped quotes, comma or semicolon separator (auto-detected). */
export function parseCSV(input: string): { headers: string[]; rows: Record<string, string>[] } {
  const text = input.replace(/^\uFEFF/, "");
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const sep = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";
  const records: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); records.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); records.push(row); }
  const nonEmpty = records.filter((r) => r.some((v) => v.trim()));
  const headers = (nonEmpty[0] ?? []).map((h) => h.trim());
  const rows = nonEmpty.slice(1).map((r) => Object.fromEntries(headers.map((h, i) => [h, (r[i] ?? "").trim()])));
  return { headers, rows };
}

export function fillTemplate(template: string, row: Record<string, string>): string {
  return template.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (all, key: string) => (key in row ? row[key] ?? "" : all));
}

/** Variables used in the design: {{col}} in texts and in image layer names. */
export function templateVariables(doc: DesignDoc): string[] {
  const found = new Set<string>();
  for (const e of doc.elements) {
    for (const s of [e.text, e.type === "image" ? e.name : undefined]) {
      for (const m of (s ?? "").matchAll(/\{\{\s*([^}]+?)\s*\}\}/g)) found.add(m[1]!);
    }
  }
  return [...found];
}

/** Applies one CSV row: replaces text variables, and swaps the picture of image layers named {{col}}. */
export function applyRow(doc: DesignDoc, row: Record<string, string>): DesignDoc {
  return {
    ...doc,
    elements: doc.elements.map((e) => {
      if (e.type === "text" && e.text) return { ...e, text: fillTemplate(e.text, row) };
      if (e.type === "image" && e.name && /\{\{/.test(e.name)) {
        const url = fillTemplate(e.name, row).trim();
        return /^https:\/\//.test(url) ? { ...e, src: url } : e;
      }
      return e;
    }),
  };
}
