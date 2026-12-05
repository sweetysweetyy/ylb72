import { z } from 'zod';
import type { Action } from '@/lib/assistant-apps.server';
import { executeToolOnce } from '@/lib/tool-execution.server';
import { sl } from './db';
import { urlSchema, customCodeSchema } from './link-schema';

const open = '/skylynk/dashboard';
export const skylynkActions: Record<string, Action> = {
  creer_lien_court: {
    description: 'Créer un lien court SkyLynk pour l’utilisateur, sans dupliquer un lien identique.',
    input: z.object({
      url: urlSchema.describe('URL HTTP ou HTTPS à raccourcir, sans identifiants.'),
      title: z.string().trim().min(1).max(120).optional().describe('Titre du lien ; par défaut le nom du domaine.'),
      custom_code: customCodeSchema.optional().describe('Code personnalisé unique, de 3 à 48 caractères ; absent : code automatique.'),
    }).strict(),
    run: async ({ db, userId }, input) => {
      const title = input.title ?? new URL(input.url).hostname;
      const code = input.custom_code || undefined;
      const payload = { original_url: input.url, title, ...(code ? { code } : {}) };
      return executeToolOnce(userId, 'skylynk__creer_lien_court', payload, async () => {
        let query = sl(db).from('sl_links').select('*').eq('user_id', userId).eq('original_url', input.url).eq('title', title);
        if (code) query = query.eq('code', code);
        const { data: existing, error: lookupError } = await query.order('created_at', { ascending: false }).limit(1).maybeSingle();
        if (lookupError) throw new Error('Lecture des liens impossible.');
        if (existing) return { ...existing, open };
        const { data, error } = await sl(db).from('sl_links').insert({ ...payload, user_id: userId }).select('*').single();
        if (error?.code === '23505') throw new Error('Ce code de lien est déjà utilisé.');
        if (error || !data) throw new Error('Le lien n’a pas pu être créé.');
        return { ...data, open };
      });
    },
  },
  lister_liens: {
    description: 'Lister les liens SkyLynk récents de l’utilisateur.',
    input: z.object({ limite: z.number().int().min(1).max(50).optional().default(20).describe('Nombre de liens à lire, de 1 à 50 ; défaut 20.') }).strict(),
    run: async ({ db, userId }, input) => {
      const { data, error } = await sl(db).from('sl_links').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(input.limite);
      if (error) throw new Error('Lecture des liens impossible.');
      return { items: data ?? [], open };
    },
  },
  analyser_visites: {
    description: 'Analyser les visites SkyLynk de l’utilisateur sur une période, éventuellement pour un lien précis.',
    input: z.object({
      link_id: z.string().uuid().optional().describe('Identifiant du lien ; absent : tous les liens de l’utilisateur.'),
      jours: z.number().int().min(1).max(365).optional().default(30).describe('Période en jours, de 1 à 365 ; défaut 30.'),
    }).strict(),
    run: async ({ db, userId }, input) => {
      if (input.link_id) {
        const { data, error } = await sl(db).from('sl_links').select('id').eq('user_id', userId).eq('id', input.link_id).maybeSingle();
        if (error || !data) throw new Error('Lien introuvable.');
      }
      const since = new Date(Date.now() - input.jours * 86400000).toISOString();
      const devices: Record<string, number> = {};
      const sources: Record<string, number> = {};
      const daily: Record<string, number> = {};
      let total = 0;
      for (let offset = 0; ; offset += 1000) {
        let query = sl(db).from('sl_visits').select('id,device,source,created_at').eq('user_id', userId).gte('created_at', since).order('created_at').order('id').range(offset, offset + 999);
        if (input.link_id) query = query.eq('link_id', input.link_id);
        const { data, error } = await query;
        if (error) throw new Error('Lecture des visites impossible.');
        for (const visit of data ?? []) {
          total++;
          devices[visit.device] = (devices[visit.device] ?? 0) + 1;
          sources[visit.source] = (sources[visit.source] ?? 0) + 1;
          const day = visit.created_at.slice(0, 10);
          daily[day] = (daily[day] ?? 0) + 1;
        }
        if (!data || data.length < 1000) break;
      }
      return { jours: input.jours, total, devices, sources, daily, open };
    },
  },
};
