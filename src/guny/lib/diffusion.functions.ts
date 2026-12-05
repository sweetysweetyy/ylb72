import { toCampaignContact, type ContactRow } from "./contact-format";
import { mergeContacts, type Contact } from "./campaign-contacts";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { diffusionDb, jsonValue } from "./diffusion-db";
import { scheduleContent, buildSnapshot, contactsForCampaign } from "./diffusion-content";
import { graphSchema, graphErrors, validateFutureDate } from "./diffusion";
import { gy } from "@/guny/lib/db";

const idSchema = z.object({ id: z.string().uuid() });
export const getDiffusion = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const db = diffusionDb(context.supabase);
  const [campaigns, schedules, workflows, emails] = await Promise.all([
    gy(context.supabase).from("guny_campaigns").select("*").eq("user_id", context.userId).order("created_at", { ascending: false }).limit(500),
    gy(db).from("guny_campaign_schedules").select("*").eq("user_id", context.userId).order("scheduled_at", { ascending: false }).limit(500),
    gy(db).from("guny_diffusion_workflows").select("*").eq("user_id", context.userId).order("updated_at", { ascending: false }).limit(500),
    gy(db).from("guny_campaign_emails").select("*").eq("user_id", context.userId).order("order_index").limit(1000),
  ]);
  if (campaigns.error || schedules.error || workflows.error || emails.error) throw new Error("Impossible de charger la diffusion. Vérifiez les tables et les accès serveur.");
  return { emails: emails.data ?? [], campaigns: campaigns.data ?? [], schedules: schedules.data ?? [], workflows: workflows.data ?? [] };
});
export const getWorkflow = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(d => idSchema.parse(d)).handler(async ({ data, context }) => {
  const db = diffusionDb(context.supabase);
  const [flow, executions] = await Promise.all([
    gy(db).from("guny_diffusion_workflows").select("*").eq("id", data.id).eq("user_id", context.userId).single(),
    gy(db).from("guny_diffusion_workflow_executions").select("id,recipient,current_node_id,status,next_evaluation_at,history").eq("workflow_id", data.id).eq("user_id", context.userId).order("created_at", { ascending: false }).limit(500),
  ]);
  if (flow.error || executions.error) throw new Error("Scénario introuvable ou accès refusé.");
  return { workflow: flow.data, executions: executions.data ?? [] };
});
const scheduleInput = z.object({ id: z.string().uuid().optional(), campaignId: z.string().uuid(), emailId: z.string().uuid().optional(), title: z.string().trim().min(1).max(120), scheduledAt: z.string().max(80) });
export const saveSchedule = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(d => scheduleInput.parse(d)).handler(async ({ data, context }) => {
  const scheduledAt = validateFutureDate(data.scheduledAt);
  const { data: campaign } = await gy(context.supabase).from("guny_campaigns").select("id,user_id,recipients").eq("id", data.campaignId).eq("user_id", context.userId).single();
  if (!campaign || !campaign.recipients.length) throw new Error("Choisissez une campagne enregistrée avec des destinataires.");
  let content: { campaign_id: string; subject: string; html: string };
  if (data.emailId) {
    const { data: email, error } = await gy(context.supabase).from("guny_campaign_emails").select("*").eq("id", data.emailId).eq("user_id", context.userId).single();
    if (error || !email) throw new Error("Email inaccessible.");
    content = scheduleContent(campaign, email);
  } else {
    if (!data.id) throw new Error("Choisissez un email de campagne.");
    const { data: previous } = await gy(context.supabase).from("guny_campaign_schedules").select("campaign_id,subject,html").eq("id", data.id).eq("user_id", context.userId).eq("status", "pending").single();
    if (!previous || previous.campaign_id !== campaign.id) throw new Error("Choisissez un email de campagne.");
    content = previous;
  }
  const row = { ...content, user_id: context.userId, title: data.title, scheduled_at: scheduledAt, updated_at: new Date().toISOString() };
  const result = data.id
    ? await gy(context.supabase).from("guny_campaign_schedules").update(row).eq("id", data.id).eq("user_id", context.userId).eq("status", "pending").select("id").single()
    : await gy(context.supabase).from("guny_campaign_schedules").insert({ ...row, status: "pending" }).select("id").single();
  if (result.error) throw new Error("Planification non enregistrée : elle a peut-être déjà démarré.");
  return result.data;
});
export const cancelSchedule = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(d => idSchema.parse(d)).handler(async ({ data, context }) => {
  const { error, data: row } = await gy(context.supabase).from("guny_campaign_schedules").update({ status: "cancelled", updated_at: new Date().toISOString() }).eq("id", data.id).eq("user_id", context.userId).eq("status", "pending").select("id").single();
  if (error || !row) throw new Error("Cet envoi a déjà démarré ou a été annulé.");
  return { ok: true };
});
export const saveWorkflow = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(d => z.object({ id: z.string().uuid().optional(), name: z.string().trim().min(1).max(120), description: z.string().max(4000), graph: graphSchema }).parse(d)).handler(async ({ data, context }) => {
  const db = diffusionDb(context.supabase);
  const row = { name: data.name, description: data.description, graph: jsonValue(data.graph), user_id: context.userId, updated_at: new Date().toISOString() };
  // Active and paused flows are immutable; enrolled recipients have a content snapshot too.
  const result = data.id ? await gy(db).from("guny_diffusion_workflows").update(row).eq("id", data.id).eq("user_id", context.userId).eq("status", "draft").select("id").single() : await gy(db).from("guny_diffusion_workflows").insert({ ...row, status: "draft" }).select("id").single();
  if (result.error || !result.data.id) throw new Error("Enregistrement impossible. Seuls les brouillons sont modifiables.");
  return { id: result.data.id };
});
export const setWorkflowStatus = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(d => z.object({ id: z.string().uuid(), status: z.enum(["active", "paused", "archived"]) }).parse(d)).handler(async ({ data, context }) => {
  const db = diffusionDb(context.supabase);
  const { data: flow } = await gy(db).from("guny_diffusion_workflows").select("*").eq("id", data.id).eq("user_id", context.userId).single();
  if (!flow || flow.status === "draft" || flow.status === "archived") throw new Error("Activez d’abord ce brouillon avec une audience.");
  const { error } = await gy(db).from("guny_diffusion_workflows").update({ status: data.status, updated_at: new Date().toISOString() }).eq("id", flow.id).eq("status", flow.status).eq("user_id", context.userId);
  if (error) throw new Error("Changement de statut impossible.");
  return { ok: true };
});
export const activateWorkflow = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(d => z.object({ id: z.string().uuid(), audienceCampaignId: z.string().uuid().optional(), contactListId: z.string().uuid().optional(), startsAt: z.string().max(80) }).refine(v => Boolean(v.audienceCampaignId) !== Boolean(v.contactListId), "Choisissez une audience.").parse(d)).handler(async ({ data, context }) => {
  const db = diffusionDb(context.supabase);
  const { data: flow } = await gy(db).from("guny_diffusion_workflows").select("*").eq("id", data.id).eq("user_id", context.userId).single();
  if (!flow || flow.status !== "draft") throw new Error("Ce scénario a déjà été activé.");
  const graph = graphSchema.parse(flow.graph), errors = graphErrors(graph);
  if (errors.length) throw new Error(errors.join(" "));
  const emailIds = [...new Set(graph.nodes.filter(n => n.type === "email" && n.emailId).map(n => n.emailId))];
  const { data: emails, error: emailError } = emailIds.length
    ? await gy(context.supabase).from("guny_campaign_emails").select("*").in("id", emailIds).eq("user_id", context.userId)
    : { data: [], error: null };
  if (emailError || !emails || emails.length !== emailIds.length) throw new Error("Un email n’est pas accessible.");
  const ids = [...new Set([...(data.audienceCampaignId ? [data.audienceCampaignId] : []), ...emails.map(e => e.campaign_id), ...graph.nodes.filter(n => n.type === "email" && !n.emailId).map(n => n.campaignId)])];
  const { data: campaigns, error } = await gy(context.supabase).from("guny_campaigns").select("*").in("id", ids).eq("user_id", context.userId);
  if (error || !campaigns || campaigns.length !== ids.length) throw new Error("Un email ou l’audience n’est pas accessible.");
  let contacts: Contact[];
  if (data.contactListId) {
    // List contacts are frozen into each enrollment snapshot at activation.
    const { data: list } = await gy(context.supabase).from("guny_contact_lists").select("id").eq("id", data.contactListId).eq("user_id", context.userId).maybeSingle();
    if (!list) throw new Error("Liste de diffusion introuvable.");
    const rows: ContactRow[] = [];
    for (let from = 0; from < 50000; from += 1000) {
      const { data: page, error: listError } = await gy(context.supabase).from("guny_contact_list_members").select("contacts:guny_contacts(email,prenom,nom,entreprise,champs)").eq("list_id", list.id).order("created_at").range(from, from + 999);
      if (listError) throw new Error("Lecture de la liste impossible.");
      for (const r of page ?? []) if (r.contacts) rows.push(r.contacts as ContactRow);
      if (!page || page.length < 1000) break;
    }
    contacts = mergeContacts(rows.map(toCampaignContact));
    await gy(context.supabase).from("guny_diffusion_workflows").update({ contact_list_id: list.id }).eq("id", flow.id);
  } else {
    const audience = campaigns.find(c => c.id === data.audienceCampaignId);
    if (!audience) throw new Error("Audience introuvable.");
    contacts = contactsForCampaign(audience);
  }
  const snapshot = buildSnapshot(graph, campaigns, contacts, emails);
  if (!contacts.length) throw new Error("Cette audience ne contient aucun destinataire.");
  const startsAt = validateFutureDate(data.startsAt), start = graph.nodes.find(n => n.type === "start");
  if (!start) throw new Error("Départ absent.");
  // Claim the draft before enrollment; a failed insertion leaves it paused, never running partially.
  const { data: claimed, error: claimError } = await gy(db).from("guny_diffusion_workflows").update({ status: "paused" }).eq("id", flow.id).eq("status", "draft").eq("updated_at", flow.updated_at).select("id").maybeSingle();
  if (claimError || !claimed) throw new Error("Ce scénario est déjà en cours d’activation.");
  const rows = contacts.map(contact => ({ workflow_id: flow.id, user_id: context.userId, recipient: contact.email, recipient_data: jsonValue({ contact, ...snapshot }), current_node_id: start.id, status: "running", next_evaluation_at: startsAt, history: [] }));
  const { error: insertError } = await gy(db).from("guny_diffusion_workflow_executions").insert(rows);
  if (insertError) { await gy(db).from("guny_diffusion_workflows").update({ status: "draft" }).eq("id", flow.id); throw new Error("Aucun prospect inscrit. Réessayez après vérification des tables."); }
  const { error: activeError } = await gy(db).from("guny_diffusion_workflows").update({ status: "active", updated_at: new Date().toISOString() }).eq("id", flow.id);
  if (activeError) throw new Error("Prospects inscrits, mais scénario en pause. Reprenez-le depuis le Studio.");
  return { count: contacts.length };
});
export const generateWorkflow = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(d => z.object({ prompt: z.string().trim().min(3).max(4000), graph: graphSchema }).parse(d)).handler(async ({ data, context }) => {
  const { data: emails, error } = await gy(context.supabase).from("guny_campaign_emails").select("id,name,subject,campaign_id,campaigns:guny_campaigns!inner(name)").eq("user_id", context.userId).order("created_at", { ascending: false }).limit(200);
  if (error) throw new Error("Bibliothèque inaccessible.");
  const { generateFlow } = await import("./diffusion-ai.server");
  return generateFlow(data.prompt, data.graph, (emails ?? []).map(e => ({ id: e.id, name: e.name, subject: e.subject, campaignName: e.campaigns.name })));
});