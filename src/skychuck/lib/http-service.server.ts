// Generic REST client used by CANDY agent + manual test.
// Handles all HTTP methods, retries on 429/5xx, structured error surface.

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface CallOptions {
  baseUrl: string;
  apiKey: string;
  authScheme?: "bearer" | "apikey" | "basic" | "none";
  method: HttpMethod;
  endpoint: string;
  query?: Record<string, string | number | boolean | undefined>;
  headers?: Record<string, string>;
  body?: unknown;
  timeoutMs?: number;
  retries?: number;
  redirect?: "follow" | "manual";
}

export interface CallResult {
  ok: boolean;
  status: number;
  durationMs: number;
  data: unknown;
  error?: string;
}

function buildUrl(baseUrl: string, endpoint: string, query?: CallOptions["query"]): string {
  const base = baseUrl.replace(/\/+$/, "");
  const path = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
  const url = new URL(base + path);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null) url.searchParams.append(k, String(v));
    }
  }
  return url.toString();
}

function authHeaders(scheme: CallOptions["authScheme"], apiKey: string): Record<string, string> {
  switch (scheme) {
    case "apikey": return { "x-api-key": apiKey };
    case "basic": return { Authorization: `Basic ${Buffer.from(apiKey).toString("base64")}` };
    case "none": return {};
    case "bearer":
    default: return { Authorization: `Bearer ${apiKey}` };
  }
}

export async function callApi(opts: CallOptions): Promise<CallResult> {
  const started = Date.now();
  const url = buildUrl(opts.baseUrl, opts.endpoint, opts.query);
  const retries = opts.retries ?? 2;
  const timeout = opts.timeoutMs ?? 20000;

  let lastError = "";
  let lastStatus = 0;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), timeout);
    try {
      const res = await fetch(url, {
        method: opts.method,
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          ...authHeaders(opts.authScheme ?? "bearer", opts.apiKey),
          ...(opts.headers ?? {}),
        },
        body: opts.body !== undefined && opts.method !== "GET"
          ? typeof opts.body === "string" ? opts.body : JSON.stringify(opts.body)
          : undefined,
        signal: controller.signal,
        redirect: opts.redirect ?? "follow",
      });
      clearTimeout(t);

      const text = await res.text();
      let data: unknown = text;
      try { data = text ? JSON.parse(text) : null; } catch { /* keep text */ }

      lastStatus = res.status;

      if (res.ok) {
        return { ok: true, status: res.status, durationMs: Date.now() - started, data };
      }

      // Retry on transient
      if ((res.status === 429 || res.status >= 500) && attempt < retries) {
        await new Promise((r) => setTimeout(r, 500 * Math.pow(2, attempt)));
        continue;
      }

      const errMsg = friendlyError(res.status, data);
      return { ok: false, status: res.status, durationMs: Date.now() - started, data, error: errMsg };
    } catch (e: unknown) {
      clearTimeout(t);
      lastError = e instanceof Error ? e.message : String(e);
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 500 * Math.pow(2, attempt)));
        continue;
      }
    }
  }
  return {
    ok: false,
    status: lastStatus,
    durationMs: Date.now() - started,
    data: null,
    error: lastError || "Network error",
  };
}

function friendlyError(status: number, data: unknown): string {
  const detail = typeof data === "object" && data && "message" in data
    ? String((data as { message: unknown }).message)
    : typeof data === "string" ? data : "";
  const base = {
    400: "Requête invalide (400)",
    401: "Clé API invalide ou expirée (401)",
    403: "Accès refusé (403)",
    404: "Endpoint introuvable (404)",
    408: "Délai dépassé (408)",
    429: "Trop de requêtes (429)",
    500: "Erreur serveur (500)",
    502: "Passerelle défaillante (502)",
    503: "Service indisponible (503)",
  }[status] ?? `Erreur HTTP ${status}`;
  return detail ? `${base} — ${detail.slice(0, 200)}` : base;
}
