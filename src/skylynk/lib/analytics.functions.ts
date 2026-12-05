import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { sl } from './db';
import { analyticsInput, analyticsSchema } from './analytics-schema';

export const getAnalytics = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => analyticsInput.parse(input))
  .handler(async ({ data, context }) => {
    const { data: result, error } = await sl(context.supabase).rpc('sl_get_link_analytics', { period_days: data.days, ...(data.linkId ? { selected_link: data.linkId } : {}) });
    if (error) throw new Error('Les statistiques sont indisponibles. Réessayez.');
    return analyticsSchema.parse(result);
  });
