import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/agentwebsky/types";

export type AwsClient = SupabaseClient<Database>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const aws = (c: any): AwsClient => c as AwsClient;