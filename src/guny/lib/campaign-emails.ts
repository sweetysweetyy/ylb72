import type { Tables, TablesInsert } from "@/integrations/supabase/types";
import { normalizeDesign, renderEmailHtml } from "./email-design";

export type CampaignEmail = Tables<"guny_campaign_emails">;
type Sender = Pick<Tables<"guny_campaigns">, "from_name" | "from_email" | "reply_to">;

/** A new campaign email from a design (AI or template): an independent snapshot, never linked by content. */
export function newCampaignEmail(campaignId: string, userId: string, sender: Sender, name: string, design: unknown, orderIndex: number, templateId: string | null = null): TablesInsert<"campaign_emails"> {
  const d = normalizeDesign(structuredClone(design));
  return { campaign_id: campaignId, user_id: userId, name: name.slice(0, 120) || "Nouvel email", order_index: orderIndex, subject: "", from_name: sender.from_name, from_email: sender.from_email, reply_to: sender.reply_to, design: JSON.parse(JSON.stringify(d)), html: renderEmailHtml(d), template_id: templateId, status: "draft" };
}
export function canEditEmail(status: string): boolean { return status === "draft"; }
