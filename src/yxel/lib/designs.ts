import { yx } from "@/yxel/lib/db";
import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { sanitizeElements, sanitizePages, type DesignElement, type DesignPage } from "./design-types";

export interface DesignRow {
  id: string;
  name: string;
  width: number;
  height: number;
  format_label: string | null;
  background: string;
  elements: DesignElement[];
  pages: DesignPage[];
  updated_at: string;
}

function toRow(r: {
  id: string;
  name: string;
  width: number;
  height: number;
  format_label: string | null;
  background: string;
  elements: unknown;
  pages?: unknown;
  updated_at: string;
}): DesignRow {
  const elements = sanitizeElements(r.elements);
  return { ...r, elements, pages: sanitizePages(r.pages, r.background, elements) };
}

export const designsQuery = () =>
  queryOptions({
    queryKey: ["yx_designs"],
    queryFn: async () => {
      const { data, error } = await yx(supabase)
        .from("yx_designs")
        .select("id,name,width,height,format_label,background,elements,updated_at")
        .order("updated_at", { ascending: false });
      if (error) throw error;
      return data.map(toRow);
    },
  });

export const designQuery = (id: string) =>
  queryOptions({
    queryKey: ["yx_designs", id],
    queryFn: async () => {
      const { data, error } = await yx(supabase)
        .from("yx_designs")
        .select("id,name,width,height,format_label,background,elements,pages,updated_at")
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      return data ? toRow(data) : null;
    },
    staleTime: Infinity,
  });
