import { z } from "zod";
import { snapshotEmailSchema as emailSchema, contactsForCampaign } from "./diffusion-content";
import { diffusionDb, jsonValue, type ExecutionRow } from "./diffusion-db";
import { graphSchema, graphErrors, nextNode, conditionBranch, type Graph } from "./diffusion";
import { missingFields, mailgunPersonalization, type Contact } from "./campaign-contacts";
import { mailgunGet, sendBatch, withUserMailgun } from "./mailgun.server";
import { gy } from "@/guny/lib/db";

type Db = ReturnType<typeof diffusionDb>;
const contactSchema = z.object({ email: z.string().email(), nom: z.string(), prenom: z.string(), champs: z.record(z.string(), z.string()) });
const snapshotSchema = z.object({ contact: contactSchema, graph: graphSchema, emails: z.array(emailSchema) });
const logSchema = z.array(z.object({ nodeId: z.string(), type: z.string(), at: z.string(), tag: z.string().optional(), error: z.string().optional() }));
type Log = z.infer<typeof logSchema>;
export const SCHEDULE_BATCH_SIZE = 1000;
export const MAX_RUN_TIME_MS = 20_000;
export function hasTimeBudget(startedAt: number, now = Date.now(), maxMs = MAX_RUN_TIME_MS): boolean {
  return now - startedAt < maxMs;
}
export function nextScheduleChunk<T>(items: T[], processedCount: number, batchSize = SCHEDULE_BATCH_SIZE): { chunk: T[]; nextOffset: number; isLast: boolean } {
  const start = Math.max(0, processedCount);
  const chunk = items.slice(start, start + batchSize);
  const nextOffset = start + chunk.length;
  return { chunk, nextOffset, isLast: nextOffset >= items.length };
}
export function executionTag(executionId: string, nodeId: string) { return `df-${executionId}-${nodeId}`; }
export function matchingInteraction(input: unknown, event: "clicked" | "opened", recipient: string, sentAt: number, deadline: number): boolean {
  if (!input || typeof input !== "object") return false;
  const items = (input as Record<string, unknown>)["items"];
  if (!Array.isArray(items)) return false;
  return items.some(item => {
    if (!item || typeof item !== "object") return false;
    const value = item as Record<string, unknown>, time = Number(value["timestamp"]) * 1000;
    return value["event"] === event && String(value["recipient"]).toLowerCase() === recipient.toLowerCase() && Number.isFinite(time) && time >= sentAt && time <= deadline;
  });
}
async function isSuppressed(recipient: string) {
  const results = await Promise.all(["unsubscribes", "complaints", "bounces"].map(path => mailgunGet(`/${path}/${encodeURIComponent(recipient)}`)));
  return results.some(r => r !== null);
}
async function patchExecution(db: Db, id: string, patch: Partial<ExecutionRow>) {
  const { error } = await gy(db).from("guny_diffusion_workflow_executions").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) throw new Error("Impossible d’enregistrer l’avancement du prospect.");
}
async function processExecution(db: Db, execution: ExecutionRow, now: number) {
  const snapshot = snapshotSchema.parse(execution.recipient_data);
  if (snapshot.contact.email.toLowerCase() !== execution.recipient.toLowerCase()) throw new Error("Identité du prospect incohérente.");
  const graph = snapshot.graph;
  const errors = graphErrors(graph); if (errors.length) throw new Error(errors.join(" "));
  let history: Log = logSchema.parse(execution.history), currentId: string | null = execution.current_node_id;
  for (let step = 0; currentId && step <= graph.nodes.length; step++) {
    const node = graph.nodes.find(n => n.id === currentId); if (!node) throw new Error("Nœud absent.");
    if (node.type === "end") { await patchExecution(db, execution.id, { status: "completed", history: jsonValue([...history, { nodeId: node.id, type: "completed", at: new Date(now).toISOString() }]) }); return; }
    if (node.type === "email") {
      // An intent without a committed outcome may already have reached Mailgun: never replay it.
      if (history.some(h => h.nodeId === node.id && h.type === "sending")) throw new Error("Résultat d’envoi incertain : vérifiez Mailgun avant toute nouvelle inscription.");
      const email = snapshot.emails.find(e => e.id === (node.emailId || node.campaignId));
      if (!email) throw new Error("Email absent du contenu figé.");
      const { data: parent } = await gy(db).from("guny_campaigns").select("id").eq("id", email.campaignId ?? email.id).eq("user_id", execution.user_id).maybeSingle();
      if (!parent) throw new Error("Campagne source supprimée ou accès refusé.");
      if (await isSuppressed(execution.recipient)) { await patchExecution(db, execution.id, { status: "completed", history: jsonValue([...history, { nodeId: node.id, type: "suppressed", at: new Date(now).toISOString() }]) }); return; }
      const tag = executionTag(execution.id, node.id), at = new Date().toISOString();
      history = [...history, { nodeId: node.id, type: "sending", at, tag }];
      await patchExecution(db, execution.id, { current_node_id: node.id, history: jsonValue(history) });
      const content = mailgunPersonalization(email.subject, email.html, [snapshot.contact]);
      const result = await sendBatch({ recipients: [execution.recipient], subject: content.subject, html: content.html, recipientVariables: content.variables, fromName: email.fromName, fromEmail: email.fromEmail, replyTo: email.replyTo || undefined, tag: email.campaignId ?? email.id, trackingTag: tag });
      if (!result.ok) throw new Error(result.error ?? "Envoi refusé.");
      history = history.map(h => h.nodeId === node.id && h.type === "sending" ? { ...h, type: "sent" } : h);
      const next = nextNode(graph, node.id);
      await patchExecution(db, execution.id, { status: next ? "running" : "completed", current_node_id: next ?? node.id, history: jsonValue(history), next_evaluation_at: new Date().toISOString() }); return;
    }
    if (node.type === "delay") {
      const previous = history.find(h => h.nodeId === node.id && h.type === "delay");
      if (!previous) {
        history = [...history, { nodeId: node.id, type: "delay", at: new Date(now).toISOString() }];
        await patchExecution(db, execution.id, { current_node_id: node.id, status: "waiting_delay", history: jsonValue(history), next_evaluation_at: new Date(now + node.delayHours * 3600000).toISOString() }); return;
      }
      const deadline = Date.parse(previous.at) + node.delayHours * 3600000;
      if (now < deadline) { await patchExecution(db, execution.id, { status: "waiting_delay", next_evaluation_at: new Date(deadline).toISOString() }); return; }
    }
    if (node.type === "clicked" || node.type === "opened") {
      const sent = history.find(h => h.nodeId === node.referenceNodeId && h.type === "sent");
      if (!sent?.tag) throw new Error("Aucun envoi préalable pour cette condition.");
      const sentAt = Date.parse(sent.at), deadline = sentAt + node.delayHours * 3600000;
      // Query per-message tag, not the campaign-wide KPI: each recipient/node is independent.
      const events = await mailgunGet("/events", [["tags", sent.tag], ["recipient", execution.recipient], ["event", node.type], ["begin", String(Math.floor(sentAt / 1000))], ["end", String(Math.ceil(deadline / 1000))], ["limit", "1"], ["ascending", "yes"]]);
      const branch = conditionBranch(matchingInteraction(events, node.type, execution.recipient, sentAt, deadline), now, deadline);
      if (!branch) { await patchExecution(db, execution.id, { current_node_id: node.id, status: "waiting_condition", history: jsonValue(history), next_evaluation_at: new Date(Math.min(deadline, now + 60000)).toISOString() }); return; }
      history = [...history, { nodeId: node.id, type: branch, at: new Date(now).toISOString() }];
      currentId = nextNode(graph, node.id, branch); continue;
    }
    currentId = nextNode(graph, node.id);
  }
  throw new Error("Parcours incomplet.");
}
async function processSchedule(db: Db, id: string, userId: string, startedAt: number, maxRunTimeMs = MAX_RUN_TIME_MS): Promise<{ completed: boolean; sentInRun: number }> {
  const { data: schedule } = await gy(db).from("guny_campaign_schedules").select("*").eq("id", id).eq("user_id", userId).single();
  if (!schedule) throw new Error("Planification absente.");
  const { data: campaign } = await gy(db).from("guny_campaigns").select("*").eq("id", schedule.campaign_id).eq("user_id", schedule.user_id).single();
  if (!campaign) throw new Error("Campagne absente ou propriétaire incohérent.");
  const contacts = contactsForCampaign(campaign);
  emailSchema.parse({ id: campaign.id, subject: schedule.subject, html: schedule.html, fromName: campaign.from_name, fromEmail: campaign.from_email, replyTo: campaign.reply_to ?? "" });
  if (!contacts.length || missingFields(`${schedule.subject}\n${schedule.html}`, contacts).length) throw new Error("Destinataires ou personnalisation incomplets.");
  let sent = schedule.sent_count ?? 0, failed = schedule.failed_count ?? 0, error: string | null = schedule.error ?? null, sentInRun = 0;
  const total = contacts.length;
  if ((schedule.total_count ?? 0) !== total) {
    await gy(db).from("guny_campaign_schedules").update({ total_count: total, updated_at: new Date().toISOString() }).eq("id", id);
  }
  while (sent + failed < total && hasTimeBudget(startedAt, Date.now(), maxRunTimeMs)) {
    const { chunk } = nextScheduleChunk(contacts, sent + failed, SCHEDULE_BATCH_SIZE);
    if (!chunk.length) break;
    const permitted: Contact[] = [];
    for (const contact of chunk) if (!(await isSuppressed(contact.email))) permitted.push(contact);
    if (permitted.length > 0) {
      const content = mailgunPersonalization(schedule.subject, schedule.html, permitted);
      try {
        const result = await sendBatch({ recipients: permitted.map(c => c.email), subject: content.subject, html: content.html, recipientVariables: content.variables, fromName: campaign.from_name, fromEmail: campaign.from_email, replyTo: campaign.reply_to ?? undefined, tag: campaign.id, trackingTag: `schedule-${id}` });
        if (result.ok) { sent += chunk.length; sentInRun += permitted.length; }
        else { failed += chunk.length; error = result.error; }
      } catch { failed += chunk.length; error = "Résultat d’envoi incertain. Vérifiez Mailgun avant de replanifier."; }
    } else {
      sent += chunk.length;
    }
    const { error: progressError } = await gy(db).from("guny_campaign_schedules").update({ sent_count: sent, failed_count: failed, total_count: total, error, updated_at: new Date().toISOString() }).eq("id", id);
    if (progressError) throw new Error("Résultat non enregistré : vérifiez Mailgun avant de replanifier.");
  }
  const completed = sent + failed >= total;
  if (!completed) return { completed: false, sentInRun };
  const { error: updateError } = await gy(db).from("guny_campaign_schedules").update({ status: error ? "failed" : "sent", sent_at: new Date().toISOString(), sent_count: sent, failed_count: failed, total_count: total, error, updated_at: new Date().toISOString() }).eq("id", id);
  if (updateError) throw new Error("Statut final non enregistré.");
  return { completed: true, sentInRun };
}
export async function runDiffusion(db: Db) {
  const startedAt = Date.now(), iso = new Date(startedAt).toISOString();
  const claimed = await gy(db).rpc("guny_claim_next_campaign_schedule", { p_claim_limit: 2 });
  if (claimed.error) throw new Error("Verrouillage de la planification impossible.");
  let scheduled = 0, pendingMore = 0, evaluated = 0, errors = 0;
  for (const schedule of claimed.data ?? []) {
    if (!hasTimeBudget(startedAt)) { pendingMore++; break; }
    try {
      const res = await withUserMailgun(schedule.user_id, () => processSchedule(db, schedule.id, schedule.user_id, startedAt));
      if (res.completed) scheduled++; else pendingMore++;
    }
    catch (error) { errors++; console.error("Scheduled diffusion", error); await gy(db).from("guny_campaign_schedules").update({ status: "failed", error: error instanceof Error ? error.message : "Exécution interrompue", updated_at: new Date().toISOString() }).eq("id", schedule.id); }
  }
  if (!hasTimeBudget(startedAt)) return { scheduled, pendingMore, evaluated, errors };
  const executions = await gy(db).from("guny_diffusion_workflow_executions").select("*").in("status", ["running", "waiting_delay", "waiting_condition"]).lte("next_evaluation_at", iso).order("next_evaluation_at").limit(20);
  if (executions.error) throw new Error("Exécutions inaccessibles.");
  for (const execution of executions.data ?? []) {
    if (!hasTimeBudget(startedAt)) break;
    const now = Date.now();
    const { data: flow, error: flowError } = await gy(db).from("guny_diffusion_workflows").select("id,status,user_id").eq("id", execution.workflow_id).single();
    if (flowError || !flow || flow.user_id !== execution.user_id) { errors++; await patchExecution(db, execution.id, { status: "failed" }); continue; }
    if (flow.status !== "active") continue;
    const claimIso = new Date(now).toISOString();
    const claim = await gy(db).from("guny_diffusion_workflow_executions").update({ next_evaluation_at: new Date(now + 300000).toISOString(), updated_at: claimIso, last_executed_at: claimIso }).eq("id", execution.id).eq("updated_at", execution.updated_at).eq("next_evaluation_at", execution.next_evaluation_at).select("id").maybeSingle();
    if (claim.error) throw new Error("Verrouillage du prospect impossible.");
    if (!claim.data) continue;
    try { await withUserMailgun(execution.user_id, () => processExecution(db, execution, now)); evaluated++; }
    catch (error) {
      errors++; console.error("Workflow execution", error);
      // Reload history to retain any write-ahead send intent.
      const { data: latest } = await gy(db).from("guny_diffusion_workflow_executions").select("history").eq("id", execution.id).single();
      const history = logSchema.safeParse(latest?.history);
      await patchExecution(db, execution.id, { status: "failed", history: jsonValue([...(history.success ? history.data : []), { nodeId: execution.current_node_id, type: "failed", at: claimIso, error: error instanceof Error ? error.message : "Exécution interrompue" }]) });
    }
  }
  return { scheduled, pendingMore, evaluated, errors };
}