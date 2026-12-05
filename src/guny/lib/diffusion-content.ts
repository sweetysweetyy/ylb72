import { z } from "zod";
import type { Campaign } from "./campaigns";
import type { CampaignEmail } from "./campaign-emails";
import { missingFields, normalizeContacts, type Contact } from "./campaign-contacts";
import type { Graph } from "./diffusion";

export const snapshotEmailSchema = z.object({
  id: z.string().uuid(), campaignId: z.string().uuid().optional(),
  subject: z.string().trim().min(1).max(200), html: z.string().min(1).max(500000),
  fromName: z.string().min(1).max(100), fromEmail: z.string().email(), replyTo: z.string(),
});

export function contactsForCampaign(campaign: Campaign): Contact[] {
  const metadata = new Map(normalizeContacts(campaign.recipients_data).map(c => [c.email, c]));
  return [...new Set(campaign.recipients.map(e => e.trim().toLowerCase()))].map(email => {
    if (!z.string().email().safeParse(email).success) throw new Error("Une adresse destinataire est invalide.");
    return metadata.get(email) ?? { email, nom: "", prenom: "", champs: {} };
  });
}

/** Explicit email IDs never fall back to a campaign; old graphs retain campaign references. */
export function buildSnapshot(graph: Graph, campaigns: Campaign[], contacts: Contact[], campaignEmails: CampaignEmail[] = []) {
  const emails = new Map<string, z.infer<typeof snapshotEmailSchema>>();
  for (const node of graph.nodes.filter(n => n.type === "email")) {
    const source = node.emailId ? campaignEmails.find(e => e.id === node.emailId) : campaigns.find(c => c.id === node.campaignId);
    if (!source) throw new Error("Un email du scénario est introuvable.");
    const campaignId = "campaign_id" in source ? source.campaign_id : source.id;
    const parent = campaigns.find(c => c.id === campaignId);
    if (!parent || parent.user_id !== source.user_id) throw new Error("Campagne parente inaccessible.");
    const email = snapshotEmailSchema.parse({ id: source.id, campaignId, subject: source.subject, html: source.html ?? "", fromName: source.from_name || parent.from_name, fromEmail: source.from_email || parent.from_email, replyTo: source.reply_to ?? parent.reply_to ?? "" });
    if (missingFields(`${email.subject}\n${email.html}`, contacts).length) throw new Error("Des champs personnalisés manquent dans l’audience.");
    emails.set(email.id, email);
  }
  return { graph: structuredClone(graph), emails: [...emails.values()] };
}

/** Only database content is accepted, never HTML supplied by the browser. */
export function scheduleContent(campaign: Pick<Campaign, "id" | "user_id" | "recipients">, email: Pick<CampaignEmail, "campaign_id" | "user_id" | "subject" | "html">) {
  if (email.campaign_id !== campaign.id || email.user_id !== campaign.user_id) throw new Error("Cet email n’appartient pas à cette campagne.");
  if (!campaign.recipients.length) throw new Error("Choisissez une campagne avec des destinataires.");
  const content = z.object({ subject: z.string().trim().min(1).max(200), html: z.string().min(1).max(500000) }).parse(email);
  return { campaign_id: campaign.id, ...content };
}