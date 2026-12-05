import { beforeEach, describe, expect, it, vi } from 'vitest';
import { webcrypto } from 'node:crypto';
import type { Ctx, Action } from '@/lib/assistant-apps.server';

const state = vi.hoisted(() => ({ claims: new Map<string, { status: string; result?: unknown }>(), decrypt: vi.fn(), rpc: vi.fn() }));
vi.mock('@/integrations/supabase/client.server', () => ({ supabaseAdmin: { rpc: state.rpc } }));
vi.mock('@/skylynk/lib/db', () => ({ sl: (db: unknown) => db }));
vi.mock('@/skychuck/lib/crypto.server', () => ({ decryptSecret: state.decrypt }));
vi.mock('@/lib/google-tools.server', () => ({ buildAllTools: () => ({}) }));
vi.mock('@/lib/assistant-sky-actions.server', () => ({ skyActions: {} }));
vi.mock('@/lib/assistant-workflow-actions.server', () => ({ workflowActions: {} }));
vi.mock('@/lib/assistant-tep-actions.server', () => ({ tepActions: {} }));
vi.mock('@/lib/assistant-lab-operations.server', () => ({ labOperations: {} }));
vi.mock('@/lib/assistant-support-actions.server', () => ({ supportActions: {} }));
vi.mock('@/lib/assistant-commerce-actions.server', () => ({ commerceActions: {} }));
vi.mock('@/lib/assistant-bridge-actions.server', () => ({ bridgeActions: {} }));
vi.mock('@/lib/assistant-cross-actions.server', () => ({ crossActions: {} }));
import { skylynkActions } from '@/skylynk/lib/aura-actions.server';
import { skychuckActions } from '@/skychuck/lib/aura-actions.server';
import { skyqrcodeActions } from '@/skyqrcode/lib/aura-actions.server';
import { gunyActions } from '@/guny/lib/aura-actions.server';
import { buildLabAgentTools, runAppAction } from '@/lib/assistant-apps.server';
import { executeToolOnce } from '@/lib/tool-execution.server';

type Row = Record<string, unknown>;
const userId = '11111111-1111-4111-8111-111111111111';
const otherId = '22222222-2222-4222-8222-222222222222';
const appId = '33333333-3333-4333-8333-333333333333';
function harness(initial: Record<string, Row[]> = {}) {
  const tables = structuredClone(initial);
  const writes: { table: string; row: Row }[] = [];
  const queries: { table: string; filters: [string, unknown][] }[] = [];
  const db = { from(table: string) {
    let columns = '*';
    let mode = 'read';
    let payload: Row = {};
    let single = false;
    let start = 0;
    let end = Infinity;
    const filters: [string, unknown][] = [];
    const comparisons: [string, string][] = [];
    const orders: { key: string; ascending: boolean }[] = [];
    queries.push({ table, filters });
    const q = {
      select(value = '*') { columns = value; return q; },
      insert(value: Row) { mode = 'insert'; payload = value; return q; },
      update(value: Row) { mode = 'update'; payload = value; return q; },
      eq(key: string, value: unknown) { filters.push([key, value]); return q; },
      gte(key: string, value: string) { comparisons.push([key, value]); return q; },
      ilike(key: string, value: string) { filters.push([key, value.replaceAll('%', '')]); return q; },
      order(key: string, options?: { ascending?: boolean }) { orders.push({ key, ascending: options?.ascending ?? true }); return q; },
      limit(value: number) { end = value - 1; return q; },
      range(a: number, b: number) { start = a; end = b; return q; },
      single() { single = true; return q; },
      maybeSingle() { single = true; return q; },
      then(resolve: (value: { data: Row[] | Row | null; error: null }) => unknown) {
        const rows = tables[table] ??= [];
        if (mode === 'insert') {
          const row = { id: crypto.randomUUID(), created_at: new Date().toISOString(), code: 'short', ...payload };
          rows.push(row); writes.push({ table, row });
        }
        let found = mode === 'insert' ? rows.slice(-1) : rows.filter(row => filters.every(([key, value]) => row[key] === value) && comparisons.every(([key, value]) => String(row[key]) >= value));
        if (mode === 'update') found.forEach(row => Object.assign(row, payload));
        for (const order of [...orders].reverse()) found = [...found].sort((a, b) => String(a[order.key]).localeCompare(String(b[order.key])) * (order.ascending ? 1 : -1));
        found = found.slice(start, end + 1);
        const projected = found.map(row => columns === '*' ? { ...row } : Object.fromEntries(columns.split(',').map(key => [key.trim(), row[key.trim()]])));
        return Promise.resolve(resolve({ data: single ? projected[0] ?? null : projected, error: null }));
      },
    };
    return q;
  } };
  return { ctx: { db: db as unknown as Ctx['db'], userId }, writes, queries, tables };
}
function action(actions: Record<string, Action>, name: string): Action {
  const def = actions[name];
  if (!def) throw new Error(`Missing action ${name}`);
  return def;
}
async function run(actions: Record<string, Action>, name: string, ctx: Ctx, input: unknown) {
  const def = action(actions, name);
  return def.run(ctx, def.input.parse(input));
}
beforeEach(() => {
  vi.stubGlobal('crypto', webcrypto);
  state.claims.clear(); state.rpc.mockReset(); state.decrypt.mockReset();
  state.decrypt.mockResolvedValue('fixture-secret');
  state.rpc.mockImplementation(async (name: string, params: Record<string, unknown>) => {
    const key = `${params['p_user_id']}:${params['p_operation']}:${params['p_fingerprint']}`;
    if (name === 'lab_claim_tool_execution') {
      const old = state.claims.get(key);
      if (old) return { data: old.status === 'succeeded' ? { state: 'replay', result: old.result } : { state: 'blocked' }, error: null };
      state.claims.set(key, { status: 'running' });
      return { data: { state: 'execute', token: appId }, error: null };
    }
    state.claims.set(key, { status: String(params['p_status']), result: params['p_result'] });
    return { data: true, error: null };
  });
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: 'fixture-secret', api_key: 'hidden', value: 42 }), { status: 200 })));
});

describe('SkyLynk assistant actions', () => {
  it('limits lists to at most 50 with a default of 20 and rejects unknown fields', () => {
    const schema = action(skylynkActions, 'lister_liens').input;
    expect(schema.parse({})).toEqual({ limite: 20 });
    expect(schema.safeParse({ limite: 50 }).success).toBe(true);
    expect(schema.safeParse({ limite: 51 }).success).toBe(false);
    expect(schema.safeParse({ user_id: otherId }).success).toBe(false);
  });
  it('replays identical links and reuses an existing identical link only for the owner', async () => {
    const h = harness({ sl_links: [{ user_id: otherId, title: 'example.com', original_url: 'https://example.com', id: appId }] });
    const first = await run(skylynkActions, 'creer_lien_court', h.ctx, { url: 'https://example.com' });
    expect(await run(skylynkActions, 'creer_lien_court', h.ctx, { url: 'https://example.com' })).toEqual(first);
    expect(h.writes).toHaveLength(1);
    state.claims.clear();
    expect(await run(skylynkActions, 'creer_lien_court', h.ctx, { url: 'https://example.com' })).toEqual(first);
    expect(h.writes).toHaveLength(1);
    expect(h.writes[0]?.row['user_id']).toBe(userId);
  });
  it('preserves custom codes and title distinctions', async () => {
    const h = harness();
    await run(skylynkActions, 'creer_lien_court', h.ctx, { url: 'https://example.com', title: 'One', custom_code: 'my-link' });
    await run(skylynkActions, 'creer_lien_court', h.ctx, { url: 'https://example.com', title: 'Two' });
    expect(h.writes).toHaveLength(2);
    expect(h.writes[0]?.row['code']).toBe('my-link');
    expect(action(skylynkActions, 'creer_lien_court').input.safeParse({ url: 'https://example.com', custom_code: '../x' }).success).toBe(false);
  });
  it('lists only owner links newest first', async () => {
    const h = harness({ sl_links: [{ user_id: userId, id: 'old', created_at: '2020' }, { user_id: otherId, id: 'foreign', created_at: '2026' }, { user_id: userId, id: 'new', created_at: '2025' }] });
    expect(await run(skylynkActions, 'lister_liens', h.ctx, {})).toMatchObject({ items: [{ id: 'new' }, { id: 'old' }] });
  });
  it('defaults analytics to 30 days and excludes other owners and older visits', async () => {
    const h = harness({ sl_visits: [{ id: '1', user_id: userId, device: 'mobile', source: 'qr', created_at: new Date().toISOString() }, { id: '2', user_id: otherId, device: 'mobile', source: 'qr', created_at: new Date().toISOString() }, { id: '3', user_id: userId, device: 'desktop', source: 'direct', created_at: '2000-01-01' }] });
    expect(await run(skylynkActions, 'analyser_visites', h.ctx, {})).toMatchObject({ jours: 30, total: 1, devices: { mobile: 1 }, sources: { qr: 1 } });
  });
  it('refuses analytics for a foreign link', async () => {
    const h = harness({ sl_links: [{ user_id: otherId, id: appId }] });
    await expect(run(skylynkActions, 'analyser_visites', h.ctx, { link_id: appId })).rejects.toThrow('Lien introuvable');
  });
});

describe('SKY Chuck assistant actions', () => {
  const app = { id: appId, user_id: userId, app_name: 'Example', base_url: 'https://api.example.com', api_key_encrypted: 'cipher', auth_scheme: 'bearer', status: 'active' };
  it('enforces the 50 result ceiling for apps and logs', () => {
    for (const name of ['lister_apps', 'consulter_logs']) {
      const schema = action(skychuckActions, name).input;
      expect(schema.parse({})).toEqual({ limite: 20 });
      expect(schema.safeParse({ limite: 50 }).success).toBe(true);
      expect(schema.safeParse({ limite: 51 }).success).toBe(false);
    }
  });
  it('lists owner apps without encrypted keys', async () => {
    const h = harness({ chk_connected_apps: [app, { ...app, id: 'other', user_id: otherId }] });
    const result = await run(skychuckActions, 'lister_apps', h.ctx, {});
    expect(result).toMatchObject({ items: [{ id: appId }] });
    expect(JSON.stringify(result)).not.toContain('cipher');
    expect(JSON.stringify(result)).not.toContain('other');
  });
  it('does not decrypt or call an app belonging to another user', async () => {
    const h = harness({ chk_connected_apps: [{ ...app, user_id: otherId }] });
    await expect(run(skychuckActions, 'appeler_api', h.ctx, { app_id: appId, method: 'POST', endpoint: '/items' })).rejects.toThrow('introuvable');
    expect(state.decrypt).not.toHaveBeenCalled(); expect(fetch).not.toHaveBeenCalled();
  });
  it('rejects inactive apps before decrypting', async () => {
    const h = harness({ chk_connected_apps: [{ ...app, status: 'inactive' }] });
    await expect(run(skychuckActions, 'appeler_api', h.ctx, { app_id: appId, method: 'GET', endpoint: '/' })).rejects.toThrow('désactivée');
    expect(state.decrypt).not.toHaveBeenCalled();
  });
  it('rejects absolute endpoints, traversal and credential header overrides', () => {
    const schema = action(skychuckActions, 'appeler_api').input;
    const input = { app_id: appId, method: 'GET', endpoint: '/items' };
    for (const endpoint of ['https://evil.example.com', '//evil.example.com', '/%2e%2e/private']) expect(schema.safeParse({ ...input, endpoint }).success).toBe(false);
    for (const key of ['Authorization', 'Host', 'Cookie', 'x-api-key', 'X-Forwarded-Host']) expect(schema.safeParse({ ...input, headers: { [key]: 'x' } }).success).toBe(false);
  });
  it('rejects private API addresses before sending secrets', async () => {
    const h = harness({ chk_connected_apps: [{ ...app, base_url: 'https://127.0.0.1' }] });
    await expect(run(skychuckActions, 'appeler_api', h.ctx, { app_id: appId, method: 'GET', endpoint: '/' })).rejects.toThrow('publique');
    expect(state.decrypt).not.toHaveBeenCalled(); expect(fetch).not.toHaveBeenCalled();
  });
  it.each(['POST', 'PUT', 'DELETE'])('sends %s once and stores only redacted results', async method => {
    const h = harness({ chk_connected_apps: [app] });
    const input = { app_id: appId, method, endpoint: '/items', body: { title: 'One' } };
    const result = await run(skychuckActions, 'appeler_api', h.ctx, input);
    expect(await run(skychuckActions, 'appeler_api', h.ctx, input)).toEqual(result);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith('https://api.example.com/items', expect.objectContaining({ redirect: 'manual', method }));
    expect(JSON.stringify(result)).not.toContain('fixture-secret');
    expect(JSON.stringify([...state.claims.values()])).not.toContain('fixture-secret');
    expect(h.writes).toHaveLength(1);
    expect(h.writes[0]?.row['user_id']).toBe(userId);
  });
  it('does not replay GET reads', async () => {
    const h = harness({ chk_connected_apps: [app] });
    for (let i = 0; i < 2; i++) await run(skychuckActions, 'appeler_api', h.ctx, { app_id: appId, method: 'GET', endpoint: '/' });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(state.rpc).not.toHaveBeenCalled();
  });
  it('never retries uncertain external writes', async () => {
    vi.mocked(fetch).mockResolvedValue(new Response('Unavailable', { status: 503 }));
    const h = harness({ chk_connected_apps: [app] });
    const input = { app_id: appId, method: 'POST', endpoint: '/' };
    expect(await run(skychuckActions, 'appeler_api', h.ctx, input)).toMatchObject({ ok: false });
    await expect(run(skychuckActions, 'appeler_api', h.ctx, input)).rejects.toThrow('incertain');
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('filters logs by owner and app, omitting legacy secret-bearing fields', async () => {
    const h = harness({ chk_api_call_logs: [{ id: 'one', user_id: userId, app_id: appId, endpoint: '/fixture-secret', error_message: 'fixture-secret' }, { id: 'two', user_id: otherId, app_id: appId }, { id: 'three', user_id: userId, app_id: 'other' }] });
    const result = await run(skychuckActions, 'consulter_logs', h.ctx, { app_id: appId });
    expect(result).toMatchObject({ items: [{ id: 'one' }] });
    expect(JSON.stringify(result)).not.toContain('fixture-secret');
  });
});

describe('Existing write compatibility and idempotence', () => {
  it('reuses QR codes by normalized URL and dynamic flag only for their owner', async () => {
    const h = harness({ sqr_codes: [{ id: 'foreign', user_id: otherId, url: 'https://example.com/', dynamic: true }] });
    const first = await run(skyqrcodeActions, 'creer_qr_code', h.ctx, { url: 'example.com' });
    expect(await run(skyqrcodeActions, 'creer_qr_code', h.ctx, { url: 'https://example.com/' })).toEqual(first);
    state.claims.clear();
    expect(await run(skyqrcodeActions, 'creer_qr_code', h.ctx, { url: 'example.com' })).toEqual(first);
    expect(h.writes).toHaveLength(1);
    await run(skyqrcodeActions, 'creer_qr_code', h.ctx, { url: 'example.com', dynamic: false });
    expect(h.writes).toHaveLength(2);
  });
  it.each([
    ['creer_contact', { email: 'test@example.com' }, 'guny_contacts'],
    ['creer_liste', { name: 'My list' }, 'guny_contact_lists'],
    ['creer_campagne', { name: 'Campaign', subject: 'Hello' }, 'guny_campaigns'],
  ] as const)('replays Mailcraft %s without duplicating rows', async (name, input, table) => {
    const h = harness();
    const first = await run(gunyActions, name, h.ctx, input);
    expect(await run(gunyActions, name, h.ctx, input)).toEqual(first);
    expect(h.writes).toHaveLength(1);
    expect(h.writes[0]).toMatchObject({ table, row: { user_id: userId } });
    if (name === 'creer_campagne') expect(h.writes[0]?.row).toMatchObject({ status: 'draft', recipients: [] });
  });
  it('replays Smart Teams missions with the existing input and output contract', async () => {
    const h = harness({ st_teams: [{ id: appId, user_id: userId, name: 'Marketing' }] });
    const input = { team: 'Marketing', title: 'Prepare report' };
    const first = await runAppAction(h.ctx, 'smartteams', 'creer_mission_smartteams', input);
    expect(first).toMatchObject({ title: 'Prepare report', team: 'Marketing', open: '/smartteams' });
    expect(await runAppAction(h.ctx, 'smartteams', 'creer_mission_smartteams', input)).toEqual(first);
    expect(h.writes).toHaveLength(1);
    expect(h.writes[0]?.row).toMatchObject({ team_id: appId, user_id: userId, brief: '', agent_id: null });
  });
  it('registers both new apps in the shared tools with documented strict schemas', () => {
    const tools = buildLabAgentTools(['skylynk', 'skychuck']);
    expect(tools.map(tool => tool.name)).toEqual(['skylynk__creer_lien_court', 'skylynk__lister_liens', 'skylynk__analyser_visites', 'skychuck__lister_apps', 'skychuck__appeler_api', 'skychuck__consulter_logs']);
    for (const tool of tools) {
      expect(tool.parameters['additionalProperties']).toBe(false);
      const properties = tool.parameters['properties'] as Record<string, Record<string, unknown>>;
      for (const property of Object.values(properties)) expect(property['description']).toBeTruthy();
    }
  });
  it('blocks concurrent claims and isolates replay results by user', async () => {
    let finish: (() => void) | undefined;
    const wait = new Promise<void>(resolve => { finish = resolve; });
    const sideEffect = vi.fn(async () => { await wait; return { id: 'saved' }; });
    const first = executeToolOnce(userId, 'test', {}, sideEffect);
    await vi.waitFor(() => expect(state.claims.size).toBe(1));
    await expect(executeToolOnce(userId, 'test', {}, sideEffect)).rejects.toThrow('en cours');
    finish?.(); await first;
    await executeToolOnce(otherId, 'test', {}, sideEffect);
    expect(sideEffect).toHaveBeenCalledTimes(2);
  });
});
