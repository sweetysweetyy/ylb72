import { generateResponse } from "@lovable.dev/ai-gateway";

export const AGENT_MODELS = [
  { id: "openai/gpt-6-astra", label: "GPT-6 Astra (défaut)" },
  { id: "openai/gpt-6.1-sol", label: "GPT-6.1 Sol (économique)" },
  { id: "openai/gpt-5.4-mini", label: "GPT-5.4 Mini (très économique)" },
  { id: "openai/gpt-6-luna", label: "GPT-6 Luna" },
] as const;

export type AgentModel = (typeof AGENT_MODELS)[number]["id"];

export const DEFAULT_MODEL: AgentModel = "openai/gpt-6-astra";

export function normalizeModel(model: string | null | undefined): AgentModel {
  return AGENT_MODELS.some((m) => m.id === model) ? (model as AgentModel) : DEFAULT_MODEL;
}

function outputText(res: unknown): string {
  type Msg = { type: string; phase?: string; content?: Array<{ type: string; text?: string }> };
  const r = res as { output_text?: string; output?: Msg[] };
  const msgs = (r.output ?? []).filter((o) => o.type === "message");
  // Reasoning models (e.g. Luna) emit commentary + final_answer messages: keep only the final one.
  const pick = msgs.filter((o) => o.phase === "final_answer");
  const chosen = pick.length ? pick : msgs.slice(-1);
  const txt = chosen
    .flatMap((o) => o.content ?? [])
    .filter((c) => c.type === "output_text")
    .map((c) => c.text ?? "")
    .join("");
  if (txt) return txt;
  return typeof r.output_text === "string" ? r.output_text : "";
}

function firstJsonObject(s: string): string | null {
  const start = s.indexOf("{");
  if (start < 0) return null;
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < s.length; i++) {
    const ch = s[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
    } else if (ch === '"') inStr = true;
    else if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0) return s.slice(start, i + 1);
  }
  return null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function askJson(system: string, content: Array<Record<string, unknown>>, model: string): Promise<any> {
  const res = await generateResponse({
    model: model as "openai/gpt-6-astra",
    instructions: system,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    input: [{ role: "user", content: [...content, { type: "input_text", text: "Return JSON only." }] }] as any,
    text: { format: { type: "json_object" } },
  });
  const txt = outputText(res);
  const json = firstJsonObject(txt);
  if (!json) throw new Error("Réponse IA invalide");
  return JSON.parse(json);
}

export async function planTask(
  command: string,
  sites: Array<{ id: string; name: string; url: string }>,
  now: string,
  model: string = DEFAULT_MODEL,
) {
  return askJson(
    `Tu es le planificateur d'un agent web. Date et heure actuelles de l'utilisateur: ${now}.
Sites enregistrés: ${JSON.stringify(sites)}.
Si la demande concerne un site enregistré (par nom, même approximatif), renvoie son site_id (ses identifiants seront utilisés).
Sinon, renvoie start_url: l'URL du site cité par l'utilisateur (ex: "Amazon.fr" -> "https://www.amazon.fr"), ou si l'utilisateur demande de comparer plusieurs sites sans les nommer, une recherche "https://www.google.com/search?q=..." adaptée.
Réécris la demande en un objectif précis et autonome avec dates absolues (ex: "samedi prochain" -> date exacte). Conserve exactement le nombre de sites à comparer, le budget et les instructions (création de compte, ajout au panier...) donnés par l'utilisateur, sans en ajouter.
JSON: {"site_id": string|null, "start_url": string|null, "goal": string, "error": string|null}. Si rien n'est exploitable, les deux null et error explique en français.`,
    [{ type: "input_text", text: command }],
    model,
  );
}

export async function decideNext(args: {
  goal: string;
  siteName: string;
  hasCredentials: boolean;
  hasSignup: boolean;
  hasGmail: boolean;
  extraPlaceholders?: string[];
  timezone: string;
  history: Array<{ thought?: string; action: string; detail?: string; error?: string }>;
  observation: string;
  screenshot: string;
  model?: string;
}) {
  const content: Array<Record<string, unknown>> = [
    {
      type: "input_text",
      text: `OBJECTIF: ${args.goal}\nSITE DE DÉPART: ${args.siteName}\nHEURE ACTUELLE (${args.timezone}): ${new Date().toLocaleString("fr-FR", { timeZone: args.timezone })}\nHISTORIQUE: ${JSON.stringify(args.history.slice(-15))}\nPAGE ACTUELLE: ${args.observation}`,
    },
  ];
  if (args.screenshot) content.push({ type: "input_image", image_url: args.screenshot, detail: "low" });
  return askJson(
    `Tu pilotes un vrai navigateur Chromium pour accomplir l'objectif de l'utilisateur. Une action par tour.
Les éléments interactifs sont listés avec un "id". Actions possibles:
- {"action":"click","id":n}
- {"action":"type","id":n,"text":"..."}  ${args.hasCredentials ? 'Pour se connecter, utilise exactement "{{EMAIL}}" et "{{PASSWORD}}" comme texte (remplacés côté serveur).' : "Aucun identifiant n'est enregistré pour ce site."}
- Création de compte client: ${args.hasSignup ? 'utilise exactement "{{SIGNUP_EMAIL}}" et "{{SIGNUP_PASSWORD}}" (fournis par l\'utilisateur, remplacés côté serveur). Ne crée un compte que si l\'objectif le demande ou si c\'est nécessaire (ex: panier) et qu\'aucun identifiant de site n\'existe. Si le site indique que l\'email a déjà un compte, connecte-toi avec ces mêmes identifiants.' : "aucun identifiant de création de compte n'est configuré dans les paramètres: si un compte est nécessaire, utilise fail en expliquant de les renseigner."}
- {"action":"mark_signup"}  juste après avoir soumis le formulaire de création de compte (enregistre l'heure).
- {"action":"check_email","query":"from:domaine-du-site.fr"}  ${args.hasGmail ? "lit dans Gmail les emails reçus depuis la création du compte (le résultat apparaît dans l'historique: liens et texte). Utilise ensuite goto sur le lien de confirmation ou tape le code reçu. Si aucun email, réessaie check_email (2-3 fois max) éventuellement sans query." : "Gmail n'est pas connecté: si une confirmation par email est requise, utilise fail en expliquant de connecter Gmail."}
- Informations de l'utilisateur disponibles (à taper exactement, remplacées côté serveur): ${args.extraPlaceholders?.length ? args.extraPlaceholders.map((k) => `{{${k}}}`).join(", ") : "aucune"}. N'utilise les données de carte que si l'objectif demande explicitement un paiement.
- {"action":"select","id":n,"value":"valeur de l'option"}
- {"action":"press_enter","id":n}  (soumet le formulaire du champ)
- {"action":"goto","url":"https://..."}
- {"action":"scroll"} ; {"action":"wait"}
- {"action":"done","summary":"..."}  quand l'objectif est RÉELLEMENT accompli et confirmé à l'écran.
- {"action":"fail","summary":"..."}  si impossible (indisponibilité, captcha, erreur) — explique pourquoi et propose une alternative.
Pour comparer plusieurs sites, visite exactement le nombre de sites demandé par l'utilisateur (via goto), note prix/qualité dans ton "thought", puis choisis la meilleure offre respectant le budget.
Si l'objectif est d'ajouter au panier, termine sur la page du panier et mets l'URL du panier dans le summary pour que l'utilisateur paie lui-même. Ne jamais payer ni valider de commande.
Accepte les bannières cookies si elles gênent. Ne jamais inventer une confirmation: "done" seulement si la page montre la confirmation.
Le "summary" est un compte-rendu détaillé en français pour l'utilisateur (ce qui a été fait, détails de confirmation: date, heure, nombre, référence...).
JSON: {"thought":"raisonnement court en français", ...action}`,
    content,
    args.model ?? DEFAULT_MODEL,
  );
}