export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      biz_links: {
        Row: { id: string; user_id: string; contact_id: string; app_slug: string; target_table: string; target_id: string; label: string; metadata: Json; created_at: string; updated_at: string }
        Insert: { id?: string; user_id?: string; contact_id: string; app_slug: string; target_table: string; target_id: string; label: string; metadata?: Json; created_at?: string; updated_at?: string }
        Update: { label?: string; metadata?: Json; updated_at?: string }
        Relationships: []
      }
      biz_appointments: {
        Row: {
          contact_id: string
          created_at: string
          id: string
          location: string
          starts_at: string
          status: string
          title: string
          user_id: string
        }
        Insert: {
          contact_id: string
          created_at?: string
          id?: string
          location?: string
          starts_at: string
          status?: string
          title: string
          user_id?: string
        }
        Update: {
          contact_id?: string
          created_at?: string
          id?: string
          location?: string
          starts_at?: string
          status?: string
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointments_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "biz_contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      biz_contact_fields: {
        Row: {
          contact_id: string
          created_at: string
          id: string
          label: string
          user_id: string
          value: string
        }
        Insert: {
          contact_id: string
          created_at?: string
          id?: string
          label: string
          user_id?: string
          value?: string
        }
        Update: {
          contact_id?: string
          created_at?: string
          id?: string
          label?: string
          user_id?: string
          value?: string
        }
        Relationships: [
          {
            foreignKeyName: "contact_fields_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "biz_contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      biz_contacts: {
        Row: {
          avatar_url: string | null
          company: string
          created_at: string
          email: string
          first_name: string
          id: string
          last_name: string
          linkedin: string
          location: string
          met_context: string
          next_followup_at: string | null
          phone: string
          quote: string
          relation_score: number
          share_enabled: boolean
          share_token: string
          status: string
          title: string
          updated_at: string
          user_id: string
          website: string
        }
        Insert: {
          avatar_url?: string | null
          company?: string
          created_at?: string
          email?: string
          first_name?: string
          id?: string
          last_name?: string
          linkedin?: string
          location?: string
          met_context?: string
          next_followup_at?: string | null
          phone?: string
          quote?: string
          relation_score?: number
          share_enabled?: boolean
          share_token?: string
          status?: string
          title?: string
          updated_at?: string
          user_id?: string
          website?: string
        }
        Update: {
          avatar_url?: string | null
          company?: string
          created_at?: string
          email?: string
          first_name?: string
          id?: string
          last_name?: string
          linkedin?: string
          location?: string
          met_context?: string
          next_followup_at?: string | null
          phone?: string
          quote?: string
          relation_score?: number
          share_enabled?: boolean
          share_token?: string
          status?: string
          title?: string
          updated_at?: string
          user_id?: string
          website?: string
        }
        Relationships: []
      }
      biz_documents: {
        Row: {
          contact_id: string
          created_at: string
          id: string
          mime: string
          name: string
          size: number
          storage_path: string
          user_id: string
        }
        Insert: {
          contact_id: string
          created_at?: string
          id?: string
          mime?: string
          name: string
          size?: number
          storage_path: string
          user_id?: string
        }
        Update: {
          contact_id?: string
          created_at?: string
          id?: string
          mime?: string
          name?: string
          size?: number
          storage_path?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "documents_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "biz_contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      biz_interactions: {
        Row: {
          contact_id: string
          content: string
          created_at: string
          id: string
          kind: string
          user_id: string
        }
        Insert: {
          contact_id: string
          content: string
          created_at?: string
          id?: string
          kind?: string
          user_id?: string
        }
        Update: {
          contact_id?: string
          content?: string
          created_at?: string
          id?: string
          kind?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "interactions_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "biz_contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      biz_invoices: {
        Row: {
          amount: number
          contact_id: string
          created_at: string
          id: string
          issued_at: string
          number: string
          status: string
          user_id: string
        }
        Insert: {
          amount?: number
          contact_id: string
          created_at?: string
          id?: string
          issued_at?: string
          number: string
          status?: string
          user_id?: string
        }
        Update: {
          amount?: number
          contact_id?: string
          created_at?: string
          id?: string
          issued_at?: string
          number?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoices_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "biz_contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      biz_profiles: {
        Row: {
          avatar_url: string | null
          company: string
          created_at: string
          email: string
          full_name: string
          id: string
          linkedin: string
          location: string
          phone: string
          share_enabled: boolean
          share_token: string
          title: string
          updated_at: string
          website: string
        }
        Insert: {
          avatar_url?: string | null
          company?: string
          created_at?: string
          email?: string
          full_name?: string
          id: string
          linkedin?: string
          location?: string
          phone?: string
          share_enabled?: boolean
          share_token?: string
          title?: string
          updated_at?: string
          website?: string
        }
        Update: {
          avatar_url?: string | null
          company?: string
          created_at?: string
          email?: string
          full_name?: string
          id?: string
          linkedin?: string
          location?: string
          phone?: string
          share_enabled?: boolean
          share_token?: string
          title?: string
          updated_at?: string
          website?: string
        }
        Relationships: []
      }
      biz_tasks: {
        Row: {
          contact_id: string
          created_at: string
          done: boolean
          due_at: string | null
          id: string
          title: string
          user_id: string
        }
        Insert: {
          contact_id: string
          created_at?: string
          done?: boolean
          due_at?: string | null
          id?: string
          title: string
          user_id?: string
        }
        Update: {
          contact_id?: string
          created_at?: string
          done?: boolean
          due_at?: string | null
          id?: string
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "biz_contacts"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      biz_get_shared_card: { Args: { _token: string }; Returns: Json }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
