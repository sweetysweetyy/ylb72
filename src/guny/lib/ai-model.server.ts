import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { resolveAppAiModel } from "@/lib/ai-models.server";

export type GunyTextModel = "openai/gpt-6-astra" | "openai/gpt-6.1-sol" | "openai/gpt-6-luna";

export async function resolveGunyAiModel(db: SupabaseClient<Database>, userId: string): Promise<GunyTextModel> {
  const model = await resolveAppAiModel(db, userId, "guny");
  switch (model) {
    case "openai/gpt-6-sol": return "openai/gpt-6.1-sol";
    case "openai/gpt-6-astra":
    case "openai/gpt-6-luna": return model;
    default: return "openai/gpt-6-astra";
  }
}