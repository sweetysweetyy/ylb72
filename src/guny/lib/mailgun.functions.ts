import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { mailgunConfig, sendBatch, withUserMailgun } from "./mailgun.server";
import { mailgunPersonalization, missingFields, normalizeContacts, personalize } from "./campaign-contacts";
import { gy } from "@/guny/lib/db";

export const getMailgunStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => withUserMailgun(context.userId, async () => {
    const c = mailgunConfig();
    return { configured: c !== null, domain: c?.domain ?? null };
  }));

const email = z.string().trim().email().max(254);

export const sendTestEmail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({
      to: email,
      subject: z.string().trim().min(1).max(200),
      html: z.string().min(1).max(500_000),
      fromName: z.string().trim().min(1).max(100),
      fromEmail: email,
      contact: z.object({ email, nom: z.string().max(500), prenom: z.string().max(500), champs: z.record(z.string(), z.string().max(5000)) }).optional(),
    }).parse(d),
  )
  .handler(async ({ data, context }) => withUserMailgun(context.userId, async () => {
    if (missingFields(`${data.subject}\n${data.html}`, data.contact ? [data.contact] : [{ email: "", nom: "", prenom: "", champs: {} }]).length) return { ok: false, error: "Les champs personnalisés sont incomplets." };
    const r = await sendBatch({ ...data, subject: `[TEST] ${personalize(data.subject, data.contact)}`, html: personalize(data.html, data.contact, true), recipients: [data.to] });
    return r;
  }));

/** Send one campaign email to its campaign audience. Mailgun tags: campaign id (campaign KPIs) and email id. */
export const sendCampaignEmail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ emailId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => withUserMailgun(context.userId, async () => {
    const sb = context.supabase;
    const { data: e } = await gy(sb).from("guny_campaign_emails").select("*").eq("id", data.emailId).eq("user_id", context.userId).maybeSingle();
    if (!e) return { ok: false, sent: 0, failed: 0, error: "Email introuvable." };
    if (e.status !== "draft") return { ok: false, sent: 0, failed: 0, error: "Email déjà envoyé." };
    const { data: c } = await gy(sb).from("guny_campaigns").select("*").eq("id", e.campaign_id).eq("user_id", context.userId).maybeSingle();
    if (!c) return { ok: false, sent: 0, failed: 0, error: "Campagne introuvable." };
    if (!mailgunConfig()) return { ok: false, sent: 0, failed: 0, error: "Mailgun n'est pas encore configuré (clé API et domaine)." };
    if (!e.subject.trim() || !e.html || !e.from_name || !e.from_email) return { ok: false, sent: 0, failed: 0, error: "Objet, contenu ou expéditeur manquant." };
    const metadata = new Map(normalizeContacts(c.recipients_data).map((contact) => [contact.email, contact]));
    const contacts = c.recipients.map((email) => metadata.get(email.trim().toLowerCase()) ?? { email, nom: "", prenom: "", champs: {} });
    if (!contacts.length || missingFields(`${e.subject}\n${e.html}`, contacts).length) return { ok: false, sent: 0, failed: 0, error: "Destinataires ou champs personnalisés incomplets." };
    // Claim the draft first so a double click cannot send twice.
    const { data: claimed } = await gy(sb).from("guny_campaign_emails").update({ status: "sending" }).eq("id", e.id).eq("status", "draft").select("id").maybeSingle();
    if (!claimed) return { ok: false, sent: 0, failed: 0, error: "Envoi déjà en cours." };
    const personalized = mailgunPersonalization(e.subject, e.html, contacts);
    let sent = 0, failed = 0, lastError: string | null = null;
    for (let i = 0; i < c.recipients.length; i += 1000) {
      const batch = c.recipients.slice(i, i + 1000);
      const r = await sendBatch({
        recipients: batch, subject: personalized.subject, html: personalized.html,
        recipientVariables: personalized.variables,
        fromName: e.from_name, fromEmail: e.from_email, replyTo: e.reply_to ?? undefined,
        tag: c.id, trackingTag: e.id,
      });
      if (r.ok) sent += batch.length; else { failed += batch.length; lastError = r.error; }
    }
    const status = failed === 0 ? "sent" : sent === 0 ? "failed" : "partial";
    const now = new Date().toISOString();
    await gy(sb).from("guny_campaign_emails").update({ status }).eq("id", e.id);
    await gy(sb).from("guny_campaigns").update({ status, sent_count: c.sent_count + sent, failed_count: c.failed_count + failed, error: lastError, sent_at: now }).eq("id", c.id);
    return { ok: failed === 0, sent, failed, error: lastError };
 }));
