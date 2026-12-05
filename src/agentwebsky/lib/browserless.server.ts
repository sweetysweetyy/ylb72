// Real remote Chromium driven through Browserless BrowserQL (HTTP).
// Each call runs actions, observes the page, screenshots it, and keeps the
// browser alive via reconnect() so the next step continues the same session.

const DEFAULT_ENDPOINT = "https://production-sfo.browserless.io/chromium/bql";
// Browserless plans cap reconnect at 90s; higher values are rejected.
const SESSION_TIMEOUT_MS = 90000;

export type AgentAction =
  | { action: "goto"; url: string }
  | { action: "click"; id: number }
  | { action: "type"; id: number; text: string }
  | { action: "select"; id: number; value: string }
  | { action: "press_enter"; id: number }
  | { action: "scroll" }
  | { action: "wait" };

export type Observation = {
  url: string;
  title: string;
  text: string;
  elements: Array<Record<string, string | number>>;
};

const OBSERVE_JS = `(() => {
  document.querySelectorAll('[data-agent-id]').forEach(e => e.removeAttribute('data-agent-id'));
  const sel = 'a,button,input,select,textarea,[role=button],[role=link],[role=option],[role=tab],[role=checkbox],[role=gridcell],[onclick],label,td[data-date],[tabindex]';
  const out = []; let i = 0;
  for (const el of document.querySelectorAll(sel)) {
    const r = el.getBoundingClientRect();
    const st = getComputedStyle(el);
    if (r.width < 2 || r.height < 2 || st.visibility === 'hidden' || st.display === 'none') continue;
    if (i >= 150) break;
    i++;
    el.setAttribute('data-agent-id', String(i));
    const o = { id: i, tag: el.tagName.toLowerCase() };
    const t = (el.innerText || el.value || '').trim().replace(/\\s+/g, ' ').slice(0, 80);
    if (t && el.type !== 'password') o.text = t;
    for (const a of ['type','name','placeholder','aria-label','href','title']) { const v = el.getAttribute(a); if (v) o[a] = v.slice(0, 80); }
    if (el.tagName === 'SELECT') o.options = Array.from(el.options).slice(0, 30).map(x => x.value + '=' + x.text).join(' | ');
    out.push(o);
  }
  return JSON.stringify({ url: location.href, title: document.title, text: (document.body?.innerText || '').replace(/\\s+/g, ' ').slice(0, 4000), elements: out });
})()`;

function withToken(endpoint: string, token: string) {
  if (!token) throw new Error("Token Browserless manquant");
  const u = new URL(endpoint);
  u.searchParams.set("token", token);
  return u.toString();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function bql(endpoint: string, token: string, query: string, variables: Record<string, unknown>) {
  const res = await fetch(withToken(endpoint, token), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  const body = await res.text();
  if (!res.ok) throw new Error(`Browserless [${res.status}]: ${body.slice(0, 500)}`);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const json = JSON.parse(body) as { data?: Record<string, any>; errors?: Array<{ message: string }> };
  if (json.errors?.length) throw new Error(`Browserless: ${json.errors.map((e) => e.message).join("; ")}`);
  return json.data ?? {};
}

const TAIL = `
  settle: waitForTimeout(time: 1500) { time }
  obs: evaluate(content: $observe) { value }
  shot: screenshot(type: jpeg, quality: 45) { base64 }
  rc: reconnect(timeout: ${SESSION_TIMEOUT_MS}) { browserQLEndpoint }`;

function actionFragment(a: AgentAction): { decl: string; body: string; vars: Record<string, unknown> } {
  const s = (id: number) => `[data-agent-id="${id}"]`;
  switch (a.action) {
    case "goto":
      return { decl: "$url: String!", body: `act: goto(url: $url, waitUntil: domContentLoaded, timeout: 30000) { status }`, vars: { url: a.url } };
    case "click":
      return { decl: "$sel: String!", body: `act: click(selector: $sel, timeout: 10000) { time }`, vars: { sel: s(a.id) } };
    case "type":
      return {
        decl: "$sel: String!, $text: String!, $clear: String!",
        body: `clr: evaluate(content: $clear) { value }\n  act: type(selector: $sel, text: $text, delay: [20, 60], timeout: 10000) { time }`,
        vars: { sel: s(a.id), text: a.text, clear: `(() => { const e = document.querySelector('${s(a.id)}'); if (e) { e.focus(); e.value = ''; } return 'ok'; })()` },
      };
    case "select":
      return {
        decl: "$js: String!",
        body: `act: evaluate(content: $js) { value }`,
        vars: { js: `(() => { const e = document.querySelector('${s(a.id)}'); if (!e) return 'missing'; e.value = ${JSON.stringify(a.value)}; e.dispatchEvent(new Event('input', {bubbles:true})); e.dispatchEvent(new Event('change', {bubbles:true})); return e.value; })()` },
      };
    case "press_enter":
      return {
        decl: "$js: String!",
        body: `act: evaluate(content: $js) { value }`,
        vars: { js: `(() => { const e = document.querySelector('${s(a.id)}'); if (!e) return 'missing'; const f = e.form; if (f) { f.requestSubmit ? f.requestSubmit() : f.submit(); return 'submitted'; } e.dispatchEvent(new KeyboardEvent('keydown', {key:'Enter', bubbles:true})); return 'enter'; })()` },
      };
    case "scroll":
      return { decl: "$js: String!", body: `act: evaluate(content: $js) { value }`, vars: { js: "(() => { window.scrollBy(0, window.innerHeight * 0.8); return 'ok'; })()" } };
    case "wait":
      return { decl: "", body: `act: waitForTimeout(time: 2500) { time }`, vars: {} };
  }
}

export type Cookie = Record<string, unknown>;
export type StepResult = { observation: Observation; screenshot: string; endpoint: string; cookies: Cookie[] };

const COOKIE_FIELDS = "name value domain path secure httpOnly sameSite expires";

async function step(endpoint: string, token: string, action: AgentAction, restore: Cookie[] | null): Promise<StepResult> {
  const frag = actionFragment(action);
  const decls = ["$observe: String!", restore ? "$cookies: [CookieInput]!" : "", frag.decl].filter(Boolean).join(", ");
  const head = restore ? `setc: cookies(cookies: $cookies) { cookies { name } }\n  ` : "";
  const query = `mutation Step(${decls}) {\n  ${head}${frag.body}\n${TAIL}\n  getc: cookies { cookies { ${COOKIE_FIELDS} } }\n}`;
  const vars: Record<string, unknown> = { observe: OBSERVE_JS, ...frag.vars };
  if (restore) vars["cookies"] = restore;
  const data = await bql(endpoint, token, query, vars);
  const observation = JSON.parse(data["obs"]?.value ?? "{}") as Observation;
  return {
    observation,
    screenshot: data["shot"]?.base64 ? `data:image/jpeg;base64,${data["shot"].base64}` : "",
    endpoint: data["rc"]?.browserQLEndpoint ?? "",
    cookies: (data["getc"]?.cookies ?? []) as Cookie[],
  };
}

// `restore` cookies are injected before the action (used when opening a fresh browser).
export async function runBrowserStep(
  config: { apiKey: string; endpoint?: string },
  sessionEndpoint: string | null,
  action: AgentAction,
  restore: Cookie[] = [],
): Promise<StepResult> {
  const endpoint = sessionEndpoint ?? config.endpoint ?? DEFAULT_ENDPOINT;
  const clean = restore.filter((c) => c && c["name"] && c["domain"]).map((c) => {
    const o: Cookie = { name: c["name"], value: c["value"] ?? "", domain: c["domain"], path: c["path"] ?? "/" };
    for (const k of ["secure", "httpOnly", "sameSite"]) if (c[k] != null) o[k] = c[k];
    if (typeof c["expires"] === "number" && (c["expires"] as number) > 0) o["expires"] = c["expires"];
    return o;
  });
  if (!clean.length) return step(endpoint, config.apiKey, action, null);
  try {
    return await step(endpoint, config.apiKey, action, clean);
  } catch (e) {
    console.error("cookie restore failed, retrying without", e instanceof Error ? e.message : e);
    return step(endpoint, config.apiKey, action, null);
  }
}