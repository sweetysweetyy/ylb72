import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { gy } from "@/guny/lib/db";

export const templatesQuery = queryOptions({
  queryKey: ["templates"],
  queryFn: async () => {
    const { data, error } = await gy(supabase).from("guny_templates").select("id,name,step,validated,updated_at").order("updated_at", { ascending: false });
    if (error) throw error;
    return data;
  },
});

export const campaignsQuery = queryOptions({
  queryKey: ["campaigns"],
  queryFn: async () => {
    const { data, error } = await gy(supabase).from("guny_campaigns").select("id,template_id,name,subject,status,sent_count,failed_count,recipients,sent_at,created_at,error").order("created_at", { ascending: false });
    if (error) throw error;
    return data;
  },
});

export const templateQuery = (id: string) => queryOptions({
  queryKey: ["template", id],
  queryFn: async () => {
    const { data, error } = await gy(supabase).from("guny_templates").select("*").eq("id", id).maybeSingle();
    if (error) throw error;
    return data;
  },
});

export const studioCampaignQuery = (templateId: string, campaignId?: string) => queryOptions({
  queryKey: ["studio-campaign", templateId, campaignId ?? null],
  queryFn: async () => {
    let query = gy(supabase).from("guny_campaigns").select("*").eq("template_id", templateId);
    query = campaignId ? query.eq("id", campaignId) : query.eq("status", "draft");
    const { data, error } = await query.order("updated_at", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (error) throw error;
    return data;
  },
});

export const profileQuery = queryOptions({
  queryKey: ["profile"],
  queryFn: async () => {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return null;
    const { data, error } = await gy(supabase).from("guny_settings").select("display_name,sender_name,sender_email").eq("user_id", u.user.id).maybeSingle();
    if (error) throw error;
    return { ...data, email: u.user.email ?? "", id: u.user.id };
  },
});

export const campaignQuery = (id: string) => queryOptions({
  queryKey: ["campaign-detail", id],
  queryFn: async () => {
    const [campaign, emails] = await Promise.all([
      gy(supabase).from("guny_campaigns").select("*").eq("id", id).maybeSingle(),
      gy(supabase).from("guny_campaign_emails").select("id,name,subject,status,order_index,template_id,updated_at").eq("campaign_id", id).order("order_index").order("created_at"),
    ]);
    if (campaign.error || emails.error) throw campaign.error ?? emails.error;
    return campaign.data ? { campaign: campaign.data, emails: emails.data } : null;
  },
});

export const campaignEmailQuery = (id: string) => queryOptions({
  queryKey: ["campaign-email", id],
  queryFn: async () => {
    const { data: email, error } = await gy(supabase).from("guny_campaign_emails").select("*").eq("id", id).maybeSingle();
    if (error) throw error;
    if (!email) return null;
    const { data: campaign, error: cError } = await gy(supabase).from("guny_campaigns").select("*").eq("id", email.campaign_id).maybeSingle();
    if (cError) throw cError;
    return campaign ? { email, campaign } : null;
  },
});
