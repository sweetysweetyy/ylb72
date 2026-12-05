import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/skytalky/types";

export type SktClient = SupabaseClient<Database>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const skt = (c: any = supabase): SktClient => c as SktClient;

export const SKT_BUCKETS = {
  attachments: "skt-attachments",
  audioNotes: "skt-audio-notes",
} as const;