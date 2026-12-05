import { createClient } from '@supabase/supabase-js';
import type { Database } from '../types';
import { parseUserAgent } from './ua';
export async function resolveScan(slug: string, request: Request) {
 const url = process.env['SUPABASE_URL']; const key = process.env['SUPABASE_PUBLISHABLE_KEY'];
 if (!url || !key) throw new Error('Service indisponible');
 const client = createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: (input, init) => {
  const headers = new Headers(init?.headers); if (key.startsWith('sb_') && headers.get('Authorization') === `Bearer ${key}`) headers.delete('Authorization'); headers.set('apikey', key); return fetch(input, { ...init, headers });
 } } });
 const ua = parseUserAgent(request.headers.get('user-agent') ?? ''); const country = request.headers.get('cf-ipcountry');
 const { data, error } = await client.rpc('sqr_record_scan', { _slug: slug, _device: ua.device, _os: ua.os, _browser: ua.browser, _country: country && country !== 'XX' ? country : null });
 if (error) throw new Error('Service indisponible'); if (!data) return null;
 try { const destination = new URL(data); return ['https:', 'http:'].includes(destination.protocol) ? destination.href : null; } catch { return null; }
}
