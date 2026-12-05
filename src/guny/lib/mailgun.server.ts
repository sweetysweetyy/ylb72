import { AsyncLocalStorage } from "node:async_hooks";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { getUserMailgunConfig } from "@/lib/mailgun.server";

type GunyMailgun = { key: string; domain: string; host: string };
const store = new AsyncLocalStorage<GunyMailgun | null>();

/** Runs fn with the Mailgun credentials of userId, read from the Lab's shared mailgun_connections row. */
export async function withUserMailgun<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  const c = await getUserMailgunConfig(supabaseAdmin, userId);
  return store.run(c ? { key: c.apiKey, domain: c.domain, host: c.apiBase } : null, fn);
}

export function mailgunConfig(): GunyMailgun | null {
  return store.getStore() ?? null;
}
/** Sends one message per recipient (recipient-variables keep addresses private). */
export async function sendBatch(args: {
  recipients: string[]; subject: string; html: string; fromName: string; fromEmail: string; replyTo?: string | undefined; tag?: string;
  recipientVariables?: Record<string, Record<string, string>>;
  trackingTag?: string;
}): Promise<{ ok: boolean; error: string | null }> {
  const cfg = mailgunConfig();
  if (!cfg) return { ok: false, error: "Mailgun n'est pas configuré." };
  const form = new FormData();
  form.append("from", `${args.fromName.replace(/[<>"]/g, "")} <${args.fromEmail}>`);
  for (const r of args.recipients) form.append("to", r);
  form.append("recipient-variables", JSON.stringify(Object.fromEntries(args.recipients.map((r) => [r, args.recipientVariables?.[r] ?? {}]))));
  form.append("subject", args.subject);
  form.append("html", args.html);
  if (args.replyTo) form.append("h:Reply-To", args.replyTo);
  if (args.tag) { form.append("v:campaign", args.tag); form.append("o:tag", args.tag); }
  if (args.trackingTag) form.append("o:tag", args.trackingTag);
  form.append("o:tracking", "yes");
  form.append("o:tracking-opens", "yes");
  form.append("o:tracking-clicks", "htmlonly");
  const res = await fetch(`${cfg.host}/v3/${cfg.domain}/messages`, {
    method: "POST",
    headers: { Authorization: `Basic ${btoa(`api:${cfg.key}`)}` },
    body: form,
  });
  if (!res.ok) {
    const body = await res.text();
    console.error(`Mailgun failed [${res.status}]: ${body}`);
    return { ok: false, error: `Mailgun a refusé l'envoi (${res.status}) : ${body.slice(0, 200)}` };
  }
  return { ok: true, error: null };
}

/** GET on the Mailgun API; returns null on 404 (unknown tag), throws on other errors. */
export async function mailgunGet(path: string, params: [string, string][] = []): Promise<unknown> {
  const cfg = mailgunConfig();
  if (!cfg) throw new Error("Mailgun n'est pas configuré.");
  const qs = new URLSearchParams(params).toString();
  const res = await fetch(`${cfg.host}/v3/${cfg.domain}${path}${qs ? `?${qs}` : ""}`, {
    headers: { Authorization: `Basic ${btoa(`api:${cfg.key}`)}` },
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    const body = await res.text();
    console.error(`Mailgun GET ${path} failed [${res.status}]: ${body}`);
    throw new Error(`Mailgun a refusé la lecture des statistiques (${res.status}).`);
  }
  return res.json();
}
