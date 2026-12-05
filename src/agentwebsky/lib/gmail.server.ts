// Google OAuth 2.0 + Gmail (read-only) helpers. Server-only.
export const GMAIL_SCOPES = ["https://www.googleapis.com/auth/gmail.readonly", "openid", "email"];

const enc = new TextEncoder();
const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64url = (s: string) => {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
};

export const redirectUri = (origin: string) => `${origin}/api/public/agentwebsky-google/callback`;

async function resolveGoogleCreds(userId?: string): Promise<{ clientId: string; clientSecret: string }> {
  const envId = process.env["GOOGLE_CLIENT_ID"];
  const envSecret = process.env["GOOGLE_CLIENT_SECRET"];
  if (envId && envSecret) return { clientId: envId, clientSecret: envSecret };
  if (userId) {
    const { getUserGoogleCreds } = await import("@/lib/google-credentials.server");
    return getUserGoogleCreds(userId);
  }
  throw new Error("GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET manquant");
}

// State = base64url(encrypted(json{u,o,t})) — binds the callback to the signed-in user via Supabase Vault.
export async function makeState(userId: string, origin: string) {
  const { encryptSecret } = await import("./crypto.server");
  const cipher = await encryptSecret(JSON.stringify({ u: userId, o: origin, t: Date.now() }));
  return b64url(enc.encode(cipher));
}

export async function readState(state: string): Promise<{ u: string; o: string } | null> {
  try {
    if (!state) return null;
    const { decryptSecret } = await import("./crypto.server");
    const plain = await decryptSecret(fromB64url(state));
    if (!plain) return null;
    const json = JSON.parse(plain) as { u: string; o: string; t: number };
    if (Date.now() - json.t > 15 * 60_000) return null;
    return json;
  } catch {
    return null;
  }
}

export async function authUrl(userId: string, origin: string, state: string) {
  const { clientId } = await resolveGoogleCreds(userId);
  const p = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri(origin),
    response_type: "code",
    scope: GMAIL_SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

async function tokenRequest(userId: string, params: Record<string, string>) {
  const { clientId, clientSecret } = await resolveGoogleCreds(userId);
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      ...params,
    }),
  });
  const body = await res.text();
  if (!res.ok) throw new Error(`Google OAuth [${res.status}]: ${body.slice(0, 300)}`);
  return JSON.parse(body) as { access_token: string; refresh_token?: string; id_token?: string };
}

export async function exchangeCode(userId: string, code: string, origin: string) {
  const t = await tokenRequest(userId, { code, grant_type: "authorization_code", redirect_uri: redirectUri(origin) });
  let email = "";
  if (t.id_token) {
    try {
      const part = t.id_token.split(".")[1] ?? "";
      email = (JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/"))) as { email?: string }).email ?? "";
    } catch { /* ignore */ }
  }
  return { refreshToken: t.refresh_token ?? "", email };
}

function decodeBody(data: string) {
  const bin = atob(data.replace(/-/g, "+").replace(/_/g, "/"));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

type Part = { mimeType?: string; body?: { data?: string }; parts?: Part[] };
function extractText(p: Part): { text: string; html: string } {
  let text = "", html = "";
  if (p.body?.data) {
    if (p.mimeType === "text/plain") text += decodeBody(p.body.data);
    else if (p.mimeType === "text/html") html += decodeBody(p.body.data);
  }
  for (const c of p.parts ?? []) { const r = extractText(c); text += r.text; html += r.html; }
  return { text, html };
}

export type MailSummary = { from: string; subject: string; date: string; text: string; links: string[] };

// Reads emails received since `sinceMs` (minus 2 min margin), optionally matching a site keyword.
export async function findRecentMails(userId: string, refreshToken: string, sinceMs: number, hint: string): Promise<MailSummary[]> {
  const { access_token } = await tokenRequest(userId, { refresh_token: refreshToken, grant_type: "refresh_token" });
  const after = Math.floor((sinceMs - 2 * 60_000) / 1000);
  const q = `after:${after}${hint ? ` ${hint}` : ""}`;
  const api = "https://gmail.googleapis.com/gmail/v1/users/me/messages";
  const h = { authorization: `Bearer ${access_token}` };
  const list = await fetch(`${api}?maxResults=5&q=${encodeURIComponent(q)}`, { headers: h });
  if (!list.ok) throw new Error(`Gmail [${list.status}]: ${(await list.text()).slice(0, 300)}`);
  const ids = ((await list.json()) as { messages?: Array<{ id: string }> }).messages ?? [];
  const out: MailSummary[] = [];
  for (const { id } of ids.slice(0, 3)) {
    const r = await fetch(`${api}/${id}?format=full`, { headers: h });
    if (!r.ok) continue;
    const m = (await r.json()) as { internalDate: string; payload: Part & { headers?: Array<{ name: string; value: string }> } };
    if (Number(m.internalDate) < sinceMs - 2 * 60_000) continue;
    const hd = (n: string) => m.payload.headers?.find((x) => x.name.toLowerCase() === n)?.value ?? "";
    const { text, html } = extractText(m.payload);
    const links = Array.from(new Set((html || text).match(/https?:\/\/[^\s"'<>]+/g) ?? []))
      .map((l) => l.replace(/&amp;/g, "&"))
      .filter((l) => !/\.(png|jpe?g|gif|svg|css)(\?|$)/i.test(l))
      .slice(0, 15);
    const plain = (text || html.replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").slice(0, 1500);
    out.push({ from: hd("from"), subject: hd("subject"), date: new Date(Number(m.internalDate)).toISOString(), text: plain, links });
  }
  return out;
}