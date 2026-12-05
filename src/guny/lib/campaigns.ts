import type { Tables } from "@/integrations/supabase/types";
export type Campaign = Tables<"guny_campaigns">;
export function canEditCampaign(status: string): boolean { return status === "draft"; }
export function campaignDraft(input: { name: string; subject: string; preheader: string; fromName: string; fromEmail: string; replyTo: string }, html: string, recipients: string[], recipientsData: unknown, templateId: string | null) {
  return { name: input.name, subject: input.subject, preheader: input.preheader || null, from_name: input.fromName, from_email: input.fromEmail, reply_to: input.replyTo || null, recipients, recipients_data: JSON.parse(JSON.stringify(recipientsData)) as Tables<"guny_campaigns">["recipients_data"], template_id: templateId, html, status: "draft" as const };
}
export function newCampaignDraft(userId: string, sender: { sender_name?: string | null; sender_email?: string | null } | null) {
  return { user_id: userId, name: "Nouvelle campagne", subject: "", from_name: sender?.sender_name ?? "", from_email: sender?.sender_email ?? "", status: "draft" as const, recipients: [] as string[] };
}
