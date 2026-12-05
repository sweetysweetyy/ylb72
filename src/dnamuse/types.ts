import type { BrandKit } from "./lib/kit";

export type DnaPos = { x: number; y: number };

export type DnaBrandRow = {
  id: string;
  user_id: string;
  name: string;
  brief: string;
  kit: BrandKit | null;
  layout: Record<string, DnaPos>;
  created_at: string;
  updated_at: string;
};

export type Database = {
  public: {
    Tables: {
      dna_brands: {
        Row: DnaBrandRow;
        Insert: {
          id?: string;
          user_id?: string;
          name?: string;
          brief?: string;
          kit?: BrandKit | null;
          layout?: Record<string, DnaPos>;
        };
        Update: {
          name?: string;
          brief?: string;
          kit?: BrandKit | null;
          layout?: Record<string, DnaPos>;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};