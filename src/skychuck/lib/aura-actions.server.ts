import { z } from 'zod';
import type { Action } from '@/lib/assistant-apps.server';
import { executeToolOnce } from '@/lib/tool-execution.server';
import { apiEndpointSchema, publicApiBase, redactApiResult } from './api-safety';
import { decryptSecret } from './crypto.server';
import { callApi } from './http-service.server';

const open = '/skychuck/apps';
const limit = z.number().int().min(1).max(50).optional().default(20).describe('Nombre de résultats, de 1 à 50 ; défaut 20.');
const headersSchema = z.record(z.string().regex(/^[A-Za-z0-9-]+$/).describe('Nom de l’en-tête HTTP.'), z.string().max(4096).regex(/^[^\r\n]*$/).describe('Valeur sans retour à la ligne.')).refine(headers =>
  Object.keys(headers).every(key => !/authorization|cookie|api[-_]?key|token|secret|^host$|^proxy-|^forwarded$|^x-forwarded-|^content-length$|^transfer-encoding$|^connection$/i.test(key)),
  'Les en-têtes d’authentification et de routage sont réservés au serveur.');
export const skychuckActions: Record<string, Action> = {
  lister_apps: {
    description: 'Lister les applications SKY Chuck de l’utilisateur sans leurs clés API.',
    input: z.object({ limite: limit }).strict(),
    run: async ({ db, userId }, input) => {
      const { data, error } = await db.from('chk_connected_apps').select('id,app_name,base_url,description,auth_scheme,status,last_connection_at,created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(input.limite);
      if (error) throw new Error('Lecture des applications impossible.');
      return { items: redactApiResult(data ?? [], ''), open };
    },
  },
  appeler_api: {
    description: 'Appeler l’API publique d’une application SKY Chuck active appartenant à l’utilisateur ; écritures protégées contre les retries.',
    input: z.object({
      app_id: z.string().uuid().describe('Identifiant d’une application connectée de l’utilisateur.'),
      method: z.enum(['GET', 'POST', 'PUT', 'DELETE']).describe('GET lit ; POST, PUT et DELETE écrivent.'),
      endpoint: apiEndpointSchema.describe('Chemin relatif commençant par /, sans domaine ni traversée de dossiers.'),
      body: z.json().optional().describe('Corps JSON ; absent : aucun corps envoyé.'),
      headers: headersSchema.optional().describe('En-têtes supplémentaires ; absent : en-têtes standards. Aucun secret ni en-tête de routage.'),
    }).strict(),
    run: async ({ db, userId }, input) => {
      const { data: app, error } = await db.from('chk_connected_apps').select('id,app_name,base_url,api_key_encrypted,auth_scheme,status').eq('user_id', userId).eq('id', input.app_id).maybeSingle();
      if (error || !app) throw new Error('Application introuvable.');
      if (app.status !== 'active') throw new Error('Application désactivée.');
      const baseUrl = publicApiBase(app.base_url);
      const authScheme = z.enum(['bearer', 'apikey', 'basic', 'none']).parse(app.auth_scheme ?? 'bearer');
      const run = async () => {
        const apiKey = authScheme === 'none' ? '' : await decryptSecret(app.api_key_encrypted);
        const result = await callApi({ baseUrl, apiKey, authScheme, method: input.method, endpoint: input.endpoint,
          ...(input.body === undefined ? {} : { body: input.body }), ...(input.headers ? { headers: input.headers } : {}),
          retries: 0, redirect: 'manual', timeoutMs: 15000 });
        const clean = redactApiResult(result, apiKey);
        const safeError = redactApiResult(result.error ?? null, apiKey);
        const { error: logError } = await db.from('chk_api_call_logs').insert({ user_id: userId, app_id: app.id, app_name: redactApiResult(app.app_name, apiKey), endpoint: redactApiResult(input.endpoint, apiKey), method: input.method, status_code: result.status, duration_ms: result.durationMs, success: result.ok, error_message: safeError });
        if (logError) throw new Error('Appel effectué mais journal non confirmé : vérifiez son résultat avant toute nouvelle tentative.');
        if (result.ok) {
          const { error: updateError } = await db.from('chk_connected_apps').update({ last_connection_at: new Date().toISOString() }).eq('user_id', userId).eq('id', app.id);
          if (updateError) throw new Error('Appel effectué mais état non confirmé : vérifiez son résultat.');
        }
        return clean;
      };
      return input.method === 'GET' ? run() : executeToolOnce(userId, 'skychuck__appeler_api', { ...input, base_url: baseUrl }, run);
    },
  },
  consulter_logs: {
    description: 'Consulter les journaux récents SKY Chuck de l’utilisateur, sans secrets.',
    input: z.object({ app_id: z.string().uuid().optional().describe('Application à filtrer ; absent : toutes les applications de l’utilisateur.'), limite: limit }).strict(),
    run: async ({ db, userId }, input) => {
      let query = db.from('chk_api_call_logs').select('id,app_id,app_name,method,status_code,duration_ms,success,created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(input.limite);
      if (input.app_id) query = query.eq('app_id', input.app_id);
      const { data, error } = await query;
      if (error) throw new Error('Lecture des journaux impossible.');
      // Legacy logs can contain secrets in endpoint/error_message: deliberately omit them.
      return { items: redactApiResult(data ?? [], ''), open: '/skychuck/logs' };
    },
  },
};
