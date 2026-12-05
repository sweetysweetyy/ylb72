import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database as Shared } from "@/integrations/supabase/types";
import type { ProfessionalConfig, Routine, RoutineRun } from "./autonomy";

type Table<Row> = { Row: Row; Insert: Partial<Row>; Update: Partial<Row>; Relationships: [] };
type State = { id: string; lease_token: string | null; lease_until: string | null; last_tick_at: string | null; pause_reason: string | null; created_at: string; updated_at: string };
type AutonomyDatabase = { public: Omit<Shared["public"], "Tables" | "Functions"> & {
  Tables: Shared["public"]["Tables"] & { st_routines: Table<Routine>; st_routine_runs: Table<RoutineRun & { user_id: string; team_id: string; scheduled_for: string | null; configuration_snapshot: Record<string, unknown>; step_runs: import("./autonomy-runner.server").StepRun[]; shared_context: Record<string, unknown> }>; st_autonomy_state: Table<State> };
  Functions: Shared["public"]["Functions"] & { st_acquire_autonomy_lease: { Args: { p_token: string }; Returns: boolean }; st_autonomy_health: { Args: Record<string, never>; Returns: { last_tick_at: string | null; paused: boolean }[] } };
}};
export function autonomyDb(client: SupabaseClient<Shared>) { return client as unknown as SupabaseClient<AutonomyDatabase>; }
export type AgentAutonomy = { id: string; user_id: string; team_id: string | null; name: string; role: string; model: string; is_chief: boolean; lab_apps: string[]; system_prompt: string; skills: string; tone: string; department: string; autonomy_config?: ProfessionalConfig };