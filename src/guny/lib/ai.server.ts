import { streamResponse, GatewayError } from "@lovable.dev/ai-gateway";
import { blockHtml, newBlock, normalizeDesign, type EmailDesign } from "./email-design";
import { cleanEmailSection } from "./email-html";
import { z } from "zod";
import type { GunyTextModel } from "./ai-model.server";

const sectionSchema = z.object({ id: z.string().regex(/^[a-zA-Z0-9_-]{1,40}$/), html: z.string().max(100000) });
const outputSchema = z.object({ backgroundColor: z.string(), contentBackground: z.string(), fontFamily: z.string(), accentColor: z.string(), sections: z.array(sectionSchema).min(1).max(40) });
const jsonSchema = {
  type: "object", additionalProperties: false,
  required: ["backgroundColor", "contentBackground", "fontFamily", "accentColor", "sections"],
  properties: {
    backgroundColor: { type: "string" }, contentBackground: { type: "string" }, fontFamily: { type: "string" }, accentColor: { type: "string" },
    sections: { type: "array", items: { type: "object", additionalProperties: false, required: ["id", "html"], properties: { id: { type: "string" }, html: { type: "string" } } } },
  },
};
const INSTRUCTIONS = `Tu conçois des emails marketing sur mesure, pas un assemblage de composants prédéfinis. Interprète précisément la demande, invente sa composition, ses proportions et sa direction artistique. Génère des sections HTML libres (pas le document HTML entier) dans sections[]. Chaque section peut contenir ses propres tableaux, colonnes, textes, liens, images, badges, cartes et séparateurs.
Contraintes de sécurité et email : HTML sans script, iframe, formulaire, événement on*, SVG ou CSS externe. Tables role="presentation" avec cellpadding="0" cellspacing="0" ; styles inline. Largeur maximale 600px, images responsives avec alt. Colonnes : td class="email-col" pour l'empilement mobile ; marges horizontales class="email-pad". Pas de flex, grid, positionnement absolu ni animations CSS. Polices sûres pour email. Couleurs hexadécimales. Fonds image, dégradés, ombres et arrondis ont un rendu variable selon les messageries : garde un fond uni de repli et un texte lisible. Aucun contenu essentiel uniquement dans une image.
Style : hiérarchie marquée, composition cohérente avec la marque et le public, contrastes accessibles, rythme et espaces maîtrisés ; ne répète pas une palette ou une disposition par défaut. Respecte les couleurs et le style explicitement demandés. Texte réaliste en français sauf autre langue demandée ; conserve les variables {PRENOM}, {NOM}, {EMAIL}, {ENTREPRISE} et autres variables existantes. Inclus un pied de page avec mentions et lien de désinscription si tu crées un email complet.
Images : réutilise strictement les URL fournies ou déjà présentes. Sans URL, utilise un emplacement https://placehold.co/600x300/png?text=Image avec alt descriptif ; ne prétends jamais qu'il s'agit d'une photo générée. La génération de photos est une action séparée.
IDs de sections courts uniques [a-zA-Z0-9_-], conserve les IDs existants. Quand une seule section est ciblée, retourne uniquement la ou les sections qui la remplacent ; ne retourne et ne modifie pas les autres.`;

export async function runDesignModel(args: { model: GunyTextModel; prompt: string; design?: unknown; blockId?: string | null }): Promise<{ design: EmailDesign | null; error: string | null }> {
  const current = args.design === undefined ? null : normalizeDesign(args.design);
  const selected = current?.blocks.find(b => b.id === args.blockId);
  if (args.blockId && !selected) return { design: null, error: "La section sélectionnée n’existe plus." };
  const asSection = (b: EmailDesign["blocks"][number], d: EmailDesign) => ({ id: b.id, html: b.type === "html" ? b.html : `<table role="presentation" width="100%">${blockHtml(b, d)}</table>` });
  const input = selected && current
    ? JSON.stringify({ demande: args.prompt, sectionCible: asSection(selected, current), couleurs: { backgroundColor: current.backgroundColor, contentBackground: current.contentBackground, accentColor: current.accentColor }, fontFamily: current.fontFamily })
    : JSON.stringify({ demande: args.prompt, modele: current ? { ...current, blocks: undefined, sections: current.blocks.map(b => asSection(b, current)) } : null });
  try {
    const request = { instructions: INSTRUCTIONS, input: [{ role: "user" as const, content: input }], text: { format: { type: "json_schema" as const, name: "custom_email", schema: jsonSchema, strict: true } } };
    const stream = args.model === "openai/gpt-6.1-sol"
      ? await streamResponse({ ...request, model: "openai/gpt-6.1-sol" })
      : args.model === "openai/gpt-6-luna"
        ? await streamResponse({ ...request, model: "openai/gpt-6-luna" })
        : await streamResponse({ ...request, model: "openai/gpt-6-astra" });
    let text = "";
    for await (const event of stream) {
      if (event.type === "response.output_text.delta") text += event.delta;
      if (event.type === "response.incomplete") throw new Error("Génération incomplète");
    }
    const result = outputSchema.parse(JSON.parse(text));
    if (new Set(result.sections.map(s => s.id)).size !== result.sections.length) throw new Error("Sections dupliquées");
    const blocks = result.sections.map(s => ({ ...newBlock("html"), id: s.id, html: cleanEmailSection(s.html) }));
    if (blocks.some(b => !b.html?.trim())) throw new Error("Section vide");
    if (selected && current) {
      const siblingIds = new Set(current.blocks.filter(b => b.id !== selected.id).map(b => b.id));
      const replacement = blocks.map((b, i) => ({ ...b, id: i === 0 ? selected.id : siblingIds.has(b.id) || b.id === selected.id ? crypto.randomUUID().slice(0, 8) : b.id }));
      return { design: { ...current, blocks: current.blocks.flatMap(b => b.id === selected.id ? replacement : [b]) }, error: null };
    }
    return { design: normalizeDesign({ ...result, blocks }), error: null };
  } catch (e) {
    console.error("AI design error", e);
    if (e instanceof GatewayError) {
      if (e.httpStatus === 429) return { design: null, error: "Trop de demandes, patientez quelques secondes." };
      if (e.httpStatus === 402) return { design: null, error: "Crédits IA épuisés. Ajoutez des crédits pour continuer." };
    }
    return { design: null, error: "La génération a échoué. Votre modèle est conservé." };
  }
}
