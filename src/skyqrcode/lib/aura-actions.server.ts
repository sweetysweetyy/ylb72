import { z } from 'zod';
import type { Action } from '@/lib/assistant-apps.server';
import { normalizeUrl } from './qr';
import { executeToolOnce } from '@/lib/tool-execution.server';

const open = '/skyqrcode/dashboard';
export const skyqrcodeActions: Record<string, Action> = {
  ouvrir_generateur: {
    description: 'Ouvrir SkyQRCode, le générateur indépendant de QR codes.',
    input: z.object({}),
    run: async () => ({ open }),
  },
  lire_qr_codes: {
    description: 'Lire les QR codes SkyQRCode de l’utilisateur, sans accéder à SkyLynk.',
    input: z.object({ limite: z.number().int().min(1).max(50).optional() }),
    run: async ({ db, userId }, input) => {
      const { data, error } = await db.from('sqr_codes').select('id,url,slug,dynamic,created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(input.limite ?? 20);
      if (error) throw new Error(error.message);
      return { items: data, open };
    },
  },
  creer_qr_code: {
    description: 'Créer réellement un QR code SkyQRCode pour une URL, dynamique avec statistiques ou statique en lien direct.',
    input: z.object({ url: z.string().trim().min(1).max(2048).describe('URL à encoder dans le QR code.'), dynamic: z.boolean().optional().describe('QR dynamique avec statistiques ; défaut true.') }).strict(),
    run: async ({ db, userId }, input) => {
      const url = normalizeUrl(input.url);
      if (!url) throw new Error('URL invalide.');
      const dynamic = input.dynamic ?? true;
      return executeToolOnce(userId, 'skyqrcode__creer_qr_code', { url, dynamic }, async () => {
        const { data: existing, error: lookupError } = await db.from('sqr_codes').select('id,url,slug,dynamic').eq('user_id', userId).eq('url', url).eq('dynamic', dynamic).order('created_at', { ascending: false }).limit(1).maybeSingle();
        if (lookupError) throw new Error(lookupError.message);
        if (existing) return { ...existing, open };
        const { data, error } = await db.from('sqr_codes').insert({ user_id: userId, url, dynamic }).select('id,url,slug,dynamic').single();
        if (error) throw new Error(error.message);
        return { ...data, open };
      });
    },
  },
  lire_statistiques: {
    description: 'Lire les scans récents des QR codes SkyQRCode de l’utilisateur.',
    input: z.object({ qr_id: z.string().uuid().optional(), limite: z.number().int().min(1).max(50).optional() }),
    run: async ({ db, userId }, input) => {
      let query = db.from('sqr_scans').select('id,qr_id,scanned_at,device,os,browser,country').eq('user_id', userId).order('scanned_at', { ascending: false }).limit(input.limite ?? 20);
      if (input.qr_id) query = query.eq('qr_id', input.qr_id);
      const { data, error } = await query;
      if (error) throw new Error(error.message);
      return { items: data, open: '/skyqrcode/stats' };
    },
  },
};