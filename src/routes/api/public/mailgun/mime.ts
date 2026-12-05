import { createFileRoute } from "@tanstack/react-router";
import PostalMime from "postal-mime";
import { verifyMailgunHmac } from "@/lib/mailgun.server";

function addresses(s: string) {
  return (s.match(/[^\s<>,;"]+@[^\s<>,;"]+/g) ?? []).map((a) => a.toLowerCase());
}

export const Route = createFileRoute("/api/public/mailgun/mime")({
  server: {
    handlers: {
      GET: async () => new Response("Nova Mail inbound endpoint OK"),
      POST: async ({ request }) => {
        const form = await request.formData();
        const ts = String(form.get("timestamp") ?? "");
        const token = String(form.get("token") ?? "");
        const sig = String(form.get("signature") ?? "");
        if (!ts || !token || !sig) return new Response("Invalid signature", { status: 401 });

        // Secret token lives only in Supabase (mg_inbound_secret); SQL functions verify it. No service key needed here.
        const inboundToken = new URL(request.url).searchParams.get("token") ?? "";
        if (inboundToken.length < 20) return new Response("Unauthorized", { status: 401 });
        const { createClient } = await import("@supabase/supabase-js");
        const db = createClient(
          process.env["SUPABASE_URL"] || "https://mlwrhfpgwyxrnbqdbdqg.supabase.co",
          process.env["SUPABASE_PUBLISHABLE_KEY"] || "sb_publishable_XNhP6c8MQ4f-rM6d7mkOfQ_hdQkZ_sB",
          { auth: { persistSession: false, autoRefreshToken: false } },
        );
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const rpc = (fn: string, args: Record<string, unknown>) => (db as any).rpc(fn, args);

        const allRecipients = addresses(String(form.get("recipient") ?? form.get("To") ?? ""));
        const domains = [...new Set(allRecipients.map((a) => a.split("@")[1] ?? "").filter(Boolean))];
        const { data: cfgs, error: cfgErr } = await rpc("mg_inbound_configs", { p_token: inboundToken, p_domains: domains });
        if (cfgErr) return new Response(cfgErr.message, { status: cfgErr.message.includes("unauthorized") ? 401 : 500 });
        let matched: { user_id: string; domain: string } | null = null;
        for (const c of (cfgs ?? []) as Array<{ user_id: string; domain: string; signing_key: string }>) {
          if (await verifyMailgunHmac(c.signing_key, ts, token, sig)) { matched = c; break; }
        }
        if (!matched) return new Response("Invalid signature", { status: 401 });
        const domain = matched.domain;

        const rawMime = form.get("body-mime");
        const raw = typeof rawMime === "string" ? rawMime : null;
        const parsed = raw ? await PostalMime.parse(raw) : null;

        const recipients = allRecipients.filter((a) => a.endsWith("@" + domain));
        const locals = [...new Set(recipients.map((a) => a.split("@")[0] ?? ""))];
        if (!locals.length) return new Response("No local recipient", { status: 200 });

        const { data: boxes } = await rpc("mg_inbound_mailboxes", { p_token: inboundToken, p_locals: locals });
        const targetUserIds = new Set<string>(((boxes ?? []) as Array<{ user_id: string }>).map((b) => b.user_id));
        if (targetUserIds.size === 0) targetUserIds.add(matched.user_id);

        const fromHeader = String(form.get("from") ?? form.get("From") ?? form.get("sender") ?? "");
        const fromAddr = parsed?.from?.address ?? addresses(fromHeader)[0] ?? "";
        const fromName = parsed?.from?.name || fromHeader.replace(/<.*>/, "").replace(/"/g, "").trim() || fromAddr;
        const subject = parsed?.subject ?? String(form.get("subject") ?? "");
        const msg = {
          from_address: fromAddr,
          from_name: fromName,
          to_addresses: String(form.get("To") ?? form.get("recipient") ?? ""),
          cc_addresses: form.get("Cc") ? String(form.get("Cc")) : null,
          subject,
          body_text: parsed?.text ?? String(form.get("body-plain") ?? form.get("stripped-text") ?? ""),
          body_html: parsed?.html ?? (form.get("body-html") ? String(form.get("body-html")) : null),
          raw_mime: raw,
          provider_message_id: parsed?.messageId ?? String(form.get("Message-Id") ?? ""),
          is_priority: /urgent|important|asap|priorit/i.test(subject) || String(form.get("X-Priority") ?? "").startsWith("1"),
        };

        // Attachments: from the parsed MIME, or Mailgun's "attachment-N" file fields as a fallback.
        const files: Array<{ filename: string; contentType: string; bytes: Uint8Array }> = [];
        for (const a of parsed?.attachments ?? []) {
          const c = a.content as ArrayBuffer | Uint8Array | string;
          const bytes = typeof c === "string" ? new TextEncoder().encode(c) : c instanceof Uint8Array ? c : new Uint8Array(c);
          files.push({ filename: a.filename || "piece-jointe", contentType: a.mimeType || "application/octet-stream", bytes });
        }
        if (!files.length) {
          for (const [key, val] of form.entries()) {
            if (/^attachment(-\d+)?$/.test(key) && typeof val !== "string") {
              files.push({ filename: val.name || "piece-jointe", contentType: val.type || "application/octet-stream", bytes: new Uint8Array(await val.arrayBuffer()) });
            }
          }
        }
        const { supabaseAdmin } = files.length ? await import("@/integrations/supabase/client.server") : { supabaseAdmin: null };

        for (const userId of targetUserIds) {
          const { data: messageId, error } = await rpc("mg_inbound_insert", { p_token: inboundToken, p_user_id: userId, p_msg: msg });
          if (error) { console.error("insert failed", error); return new Response("DB error", { status: 500 }); }
          if (!supabaseAdmin || !messageId) continue;
          for (const [i, f] of files.entries()) {
            const path = `${userId}/inbox/${messageId}/${i}-${f.filename.replace(/[^\w.-]/g, "_")}`;
            const up = await supabaseAdmin.storage.from("sendy-attachments").upload(path, f.bytes, { contentType: f.contentType, upsert: true });
            if (up.error) { console.error("attachment upload failed", up.error.message); continue; }
            const { error: attErr } = await rpc("mg_inbound_insert_attachment", {
              p_token: inboundToken, p_user_id: userId, p_message_id: messageId, p_filename: f.filename,
              p_content_type: f.contentType, p_size_bytes: f.bytes.length, p_storage_path: path,
            });
            if (attErr) console.error("attachment insert failed", attErr.message);
          }
        }
        return new Response("OK");
      },
    },
  },
});
