// Pure helpers for the MyMackenzy planner: strict JSON schema + deterministic service resolution.
export const GOOGLE_SERVICES = ["gmail", "calendar", "tasks", "drive", "docs", "sheets", "forms"] as const;

/** Strict JSON schema sent to the AI Gateway: the model cannot invent keys or service names. */
export function planJsonSchema(labApps: string[]) {
  const services = [...GOOGLE_SERVICES, ...labApps];
  return {
    type: "object", additionalProperties: false,
    required: ["name", "summary", "timezone", "agents", "triggers"],
    properties: {
      name: { type: "string" }, summary: { type: "string" }, timezone: { type: "string" },
      agents: { type: "array", items: {
        type: "object", additionalProperties: false,
        required: ["name", "role", "instructions", "services", "order"],
        properties: {
          name: { type: "string" }, role: { type: "string" }, instructions: { type: "string" },
          services: { type: "array", items: { type: "string", enum: services } },
          order: { type: "integer" },
        },
      } },
      triggers: { type: "array", items: {
        type: "object", additionalProperties: false,
        required: ["type", "cron_expr", "config_json"],
        properties: {
          type: { type: "string", enum: ["cron"] },
          cron_expr: { type: "string" },
          config_json: { type: "string", description: "Objet JSON encodé en texte, '{}' par défaut" },
        },
      } },
    },
  };
}

/** Converts the strict AI output (config_json string) back to the stored plan shape. */
export function normalizePlan(raw: unknown): unknown {
  if (!raw || typeof raw !== "object") return raw;
  const r = raw as { triggers?: unknown };
  if (!Array.isArray(r.triggers)) return raw;
  return { ...r, triggers: r.triggers.map((t) => {
    if (!t || typeof t !== "object" || !("config_json" in t)) return t;
    const { config_json, ...rest } = t as { config_json?: unknown };
    let config: unknown = {};
    try { config = typeof config_json === "string" && config_json.trim() ? JSON.parse(config_json) : {}; } catch { config = {}; }
    return { ...rest, config: config && typeof config === "object" && !Array.isArray(config) ? config : {} };
  }) };
}

// Natural-language mentions → service key (fallback when the model forgets a service).
const ALIASES: Record<string, string[]> = {
  gmail: ["gmail", "e-mail", "email", "mail"], calendar: ["agenda", "calendar", "calendrier"],
  tasks: ["google tasks"], drive: ["google drive", "drive"], docs: ["google docs"],
  sheets: ["google sheets", "sheets", "feuille de calcul"], forms: ["google forms", "formulaire google"],
  skycloud: ["sky cloud", "skycloud"], memotrack: ["memotrack", "memo track"],
};

function norm(s: string) { return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); }

/** Deterministic services for an agent: declared ones, explicit tool names (app__action), app keys or aliases cited in the text. */
export function resolveServices(agent: { services: string[]; instructions: string; role: string }, labApps: string[]): string[] {
  const known = new Set<string>([...GOOGLE_SERVICES, ...labApps]);
  const out = new Set<string>();
  for (const s of agent.services) { const k = s.split("__")[0]!.toLowerCase(); if (known.has(k)) out.add(k); }
  const text = norm(`${agent.instructions} ${agent.role}`);
  for (const m of text.matchAll(/\b([a-z]+)__[a-z_]+/g)) if (labApps.includes(m[1]!)) out.add(m[1]!);
  for (const app of labApps) if (new RegExp(`\\b${app}\\b`).test(text)) out.add(app);
  for (const [key, words] of Object.entries(ALIASES)) {
    if (!known.has(key)) continue;
    if (words.some((w) => new RegExp(`\\b${norm(w)}\\b`).test(text))) out.add(key);
  }
  return [...out];
}
