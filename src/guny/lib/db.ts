import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/guny/types";

/** Client typed to Guny's own guny_* tables only. */
export type GunyClient = SupabaseClient<Database>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const gy = (c: any): GunyClient => c as GunyClient;
