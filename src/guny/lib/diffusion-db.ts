import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
export interface WorkflowRow { id: string; user_id: string; name: string; description: string | null; status: string; graph: Json; created_at: string; updated_at: string }
export type ExecutionRow = Database["public"]["Tables"]["guny_diffusion_workflow_executions"]["Row"];
// Generated types now include the automation tables; keep this helper as a typed passthrough.
export function diffusionDb(client: SupabaseClient<Database>): SupabaseClient<Database> { return client; }
export function jsonValue(value: unknown): NonNullable<Json> { const parsed: Json = JSON.parse(JSON.stringify(value)); return parsed ?? {}; }