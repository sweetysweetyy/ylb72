import { describe, expect, it, vi, beforeEach } from 'vitest';
import { webcrypto } from 'node:crypto';
import { z } from 'zod';

const claims = new Map<string, { status: string; result?: unknown }>();
const rpc = vi.fn();
vi.mock('@/integrations/supabase/client.server', () => ({ supabaseAdmin: { rpc: (...a: unknown[]) => rpc(...a) } }));

import { hardenToolGroup, strictToolInput } from './cross-app-rules.server';
import type { Action, Ctx } from './assistant-apps.server';

const userId = '11111111-1111-4111-8111-111111111111';
const rowId = '33333333-3333-4333-8333-333333333333';
const ctx = { db: {} as Ctx['db'], userId };

beforeEach(() => {
  vi.stubGlobal('crypto', webcrypto);
  claims.clear(); rpc.mockReset();
  rpc.mockImplementation(async (name: string, p: Record<string, unknown>) => {
    const key = `${p['p_user_id']}:${p['p_operation']}:${p['p_fingerprint']}`;
    if (name === 'lab_claim_tool_execution') {
      const old = claims.get(key);
      if (old) return { data: old.status === 'succeeded' ? { state: 'replay', result: old.result } : { state: 'blocked' }, error: null };
      claims.set(key, { status: 'running' });
      return { data: { state: 'execute', token: rowId }, error: null };
    }
    claims.set(key, { status: String(p['p_status']), result: p['p_result'] });
    return { data: true, error: null };
  });
});

function group(run: Action['run']) {
  const input = z.object({ queue_id: z.string().uuid(), note: z.string().optional().default('x') });
  return { queueflow: { creer_file: { description: 'w', input, run }, lire_files: { description: 'r', input, run }, appeler_suivant: { description: 'n', input, run } } };
}

describe('Lots 3-4 hardening', () => {
  it('rejects ghost parameters and documents every field while keeping defaults', () => {
    const s = strictToolInput(z.object({ a: z.string(), b: z.number().default(2) }));
    expect(s.safeParse({ a: 'x', user_id: userId }).success).toBe(false);
    expect(s.parse({ a: 'x' })).toEqual({ a: 'x', b: 2 });
    for (const f of Object.values(s.shape)) expect((f as z.ZodType).description).toBeTruthy();
  });
  it('runs a write only once and replays its result', async () => {
    const run = vi.fn(async () => ({ id: rowId }));
    const g = hardenToolGroup(group(run))['queueflow']!;
    const first = await g['creer_file']!.run(ctx, { queue_id: rowId });
    expect(await g['creer_file']!.run(ctx, { queue_id: rowId })).toEqual(first);
    expect(run).toHaveBeenCalledTimes(1);
  });
  it('keeps reads and natively guarded transitions out of the journal', async () => {
    const run = vi.fn(async () => ({ ok: true }));
    const g = hardenToolGroup(group(run), new Set(['queueflow__appeler_suivant']))['queueflow']!;
    await g['lire_files']!.run(ctx, { queue_id: rowId });
    await g['appeler_suivant']!.run(ctx, { queue_id: rowId });
    await g['appeler_suivant']!.run(ctx, { queue_id: rowId });
    expect(rpc).not.toHaveBeenCalled();
    expect(run).toHaveBeenCalledTimes(3);
  });
  it('fails closed when the replay journal is unavailable', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'down' } });
    const run = vi.fn(async () => ({}));
    await expect(hardenToolGroup(group(run))['queueflow']!['creer_file']!.run(ctx, { queue_id: rowId })).rejects.toThrow();
    expect(run).not.toHaveBeenCalled();
  });
});
