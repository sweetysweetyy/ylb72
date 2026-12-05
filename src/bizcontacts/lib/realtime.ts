import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";

/** Keeps the address book live across devices: any change to the user's contacts, tasks or notes refetches. */
export function useContactsRealtime() {
  const qc = useQueryClient();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const bump = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        qc.invalidateQueries({ queryKey: ["biz-contacts"] });
        qc.invalidateQueries({ queryKey: ["biz-contact"] });
      }, 300);
    };
    let channel: ReturnType<typeof supabase.channel> | undefined;
    supabase.auth.getSession().then(({ data }) => {
      const uid = data.session?.user.id;
      if (!uid) return;
      channel = supabase.channel(`biz-${uid}-${Math.random().toString(36).slice(2)}`);
      for (const table of ["biz_contacts", "biz_tasks", "biz_interactions"]) {
        channel.on("postgres_changes", { event: "*", schema: "public", table, filter: `user_id=eq.${uid}` }, bump);
      }
      channel.subscribe();
    });
    return () => {
      clearTimeout(timer);
      if (channel) supabase.removeChannel(channel);
    };
  }, [qc]);
}
