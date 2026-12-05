import type { Database as Shared } from "@/integrations/supabase/types";

export type { Json } from "@/integrations/supabase/types";

type Pub = Shared["public"];
type Own<T> = { [K in keyof T as K extends `guny_${string}` ? K : never]: T[K] };

/** Mailcraft (Guny): only its own guny_* tables and RPCs. */
export type Database = {
  public: Omit<Pub, "Tables" | "Functions"> & { Tables: Own<Pub["Tables"]>; Functions: Own<Pub["Functions"]> };
};
type GunyTables = Database["public"]["Tables"];
export type Tables<T extends keyof GunyTables> = GunyTables[T]["Row"];
export type TablesInsert<T extends keyof GunyTables> = GunyTables[T]["Insert"];
export type TablesUpdate<T extends keyof GunyTables> = GunyTables[T]["Update"];
