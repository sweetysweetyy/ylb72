import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/bizcontacts/types";

export type BizClient = SupabaseClient<Database>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const biz = (c: any): BizClient => c as BizClient;
