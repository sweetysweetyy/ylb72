import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import type { Database } from '../types';
export const sqr = () => supabase as unknown as SupabaseClient<Database>;
