// Supabase types for SkyLynk's own `sl_` tables and RPCs only.
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];
export type SlLink = { id: string; user_id: string; code: string; title: string; original_url: string; clicks: number; created_at: string };
export type SlVisit = { id: string; link_id: string; user_id: string; source: string; device: string; created_at: string };
export type Database = {
  public: {
    Tables: {
      sl_links: { Row: SlLink; Insert: { id?: string; user_id?: string; code?: string; title: string; original_url: string; clicks?: number; created_at?: string }; Update: { title?: string }; Relationships: [] };
      sl_visits: { Row: SlVisit; Insert: Omit<SlVisit, 'id' | 'created_at'> & { id?: string; created_at?: string }; Update: Partial<SlVisit>; Relationships: [] };
    };
    Views: { [_ in never]: never };
    Functions: {
      sl_get_link_analytics: { Args: { period_days: number; selected_link?: string }; Returns: Json };
      sl_track_link_visit: { Args: { link_code: string; visit_device: string; visit_source: string }; Returns: string };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
