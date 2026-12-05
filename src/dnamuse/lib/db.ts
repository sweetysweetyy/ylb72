import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/dnamuse/types";

export type DnaClient = SupabaseClient<Database>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const dna = (c: any): DnaClient => c as DnaClient;