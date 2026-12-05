import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../types";

/** Typed access to Yxel's `yx_` tables (absent from the shared generated types). */
export type YxClient = SupabaseClient<Database>;
export const yx = (c: unknown): YxClient => c as YxClient;
