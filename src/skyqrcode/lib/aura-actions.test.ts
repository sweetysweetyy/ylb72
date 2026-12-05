import { describe, expect, it, vi } from 'vitest';
import type { Ctx } from '@/lib/assistant-apps.server';
import { skyqrcodeActions } from './aura-actions.server';

vi.mock('@/integrations/supabase/client.server', () => ({
  supabaseAdmin: {
    rpc: vi.fn(async (name: string) => name === 'lab_claim_tool_execution'
      ? { data: { state: 'execute', token: '22222222-2222-4222-8222-222222222222' }, error: null }
      : { data: true, error: null }),
  },
}));

function mockDb() {
  const chain = {
    select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
    then: (resolve: (v: unknown) => unknown) => resolve({ data: [], error: null }),
    insert: vi.fn().mockReturnThis(), single: vi.fn().mockResolvedValue({ data: { id: 'qr-1' }, error: null }),
  };
  const from = vi.fn().mockReturnValue(chain);
  const ctx: Ctx = { db: { from } as unknown as Ctx['db'], userId: '11111111-1111-4111-8111-111111111111' };
  return { ctx, chain, from };
}

describe('Isolation SkyQRCode / SkyLynk', () => {
  it('lit uniquement sqr_codes avec le propriétaire connecté', async () => {
    const { ctx, chain, from } = mockDb();
    const action = skyqrcodeActions['lire_qr_codes'];
    if (!action) throw new Error('Action manquante');
    await action.run(ctx, {});
    expect(from).toHaveBeenCalledWith('sqr_codes');
    expect(chain.eq).toHaveBeenCalledWith('user_id', '11111111-1111-4111-8111-111111111111');
    expect(from).not.toHaveBeenCalledWith('sl_links');
  });
  it('crée un QR code dans sqr_codes, au nom du propriétaire connecté', async () => {
    const { ctx, chain, from } = mockDb();
    const action = skyqrcodeActions['creer_qr_code'];
    if (!action) throw new Error('Action manquante');
    await action.run(ctx, { url: 'example.com', dynamic: false });
    expect(from).toHaveBeenCalledWith('sqr_codes');
    expect(chain.insert).toHaveBeenCalledWith({ user_id: '11111111-1111-4111-8111-111111111111', url: 'https://example.com', dynamic: false });
  });
  it('rejette une URL non HTTP sans écrire en base', async () => {
    const { ctx, from } = mockDb();
    const action = skyqrcodeActions['creer_qr_code'];
    if (!action) throw new Error('Action manquante');
    await expect(action.run(ctx, { url: 'javascript://example.com' })).rejects.toThrow('URL invalide');
    expect(from).not.toHaveBeenCalled();
  });
  it('lit uniquement les scans sqr_scans du propriétaire connecté', async () => {
    const { ctx, chain, from } = mockDb();
    const action = skyqrcodeActions['lire_statistiques'];
    if (!action) throw new Error('Action manquante');
    await action.run(ctx, {});
    expect(from).toHaveBeenCalledWith('sqr_scans');
    expect(chain.eq).toHaveBeenCalledWith('user_id', '11111111-1111-4111-8111-111111111111');
  });
});