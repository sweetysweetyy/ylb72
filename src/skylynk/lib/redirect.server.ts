import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/skylynk/types';
import { urlSchema, visitMetadata } from './link-schema';

export async function resolveDestination(code: string, request: Request) {
  const url = process.env['SUPABASE_URL'] || 'https://mlwrhfpgwyxrnbqdbdqg.supabase.co';
  const key = process.env['SUPABASE_PUBLISHABLE_KEY'] || 'sb_publishable_XNhP6c8MQ4f-rM6d7mkOfQ_hdQkZ_sB';
  if (!url || !key) throw new Error('Service indisponible.');
  const client = createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => {
      const headers = new Headers(init?.headers);
      if (key.startsWith('sb_') && headers.get('Authorization') === `Bearer ${key}`) headers.delete('Authorization');
      headers.set('apikey', key);
      return fetch(input, { ...init, headers });
    } },
  });
  const { source, device } = visitMetadata(request.url, request.headers.get('user-agent') ?? '');
  const { data: destination, error } = await client.rpc('sl_track_link_visit', { link_code: code, visit_source: source, visit_device: device });
  if (error) throw new Error('Service indisponible.');
  return destination ? urlSchema.parse(destination) : null;
}