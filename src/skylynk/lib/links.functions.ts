import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { sl } from './db';
import { linkSchema } from './link-schema';

export const createLink = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => linkSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { data: link, error } = await sl(context.supabase).from('sl_links').insert({ user_id: context.userId, original_url: data.url, title: data.title, ...(data.customCode ? { code: data.customCode } : {}) }).select().single();
    if (error?.code === '23505') throw new Error('Ce nom de lien est déjà utilisé. Choisissez-en un autre.');
    if (error) throw new Error('Le lien n’a pas pu être créé. Réessayez.');
    return link;
  });
