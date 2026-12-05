import { useRouteContext } from "@tanstack/react-router";
import { sqr } from "./db";
import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

import type { QrItem, QrScan } from '../types';
export type { QrItem, QrScan } from '../types';
const useKeys = () => { const { user } = useRouteContext({ from: '/_authenticated' }); return { qrKey: ['skyqrcode', user.id, 'codes'] as const, scansKey: ['skyqrcode', user.id, 'scans'] as const }; };

export function useQrCodes() {
  const qc = useQueryClient();
  const { qrKey } = useKeys();
  const query = useQuery({
    queryKey: qrKey,
    queryFn: async (): Promise<QrItem[]> => {
      const { data, error } = await sqr()
        .from("sqr_codes")
        .select("id,url,created_at,slug,dynamic")
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) throw error;
      return data;
    },
  });

  useEffect(() => {
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let cancelled = false;
    supabase.auth.getUser().then(({ data }) => {
      const uid = data.user?.id;
      if (!uid || cancelled) return;
      channel = supabase
        .channel(`sqr-${uid}-${Math.random().toString(36).slice(2)}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "sqr_codes", filter: `user_id=eq.${uid}` }, () =>
          qc.invalidateQueries({ queryKey: qrKey }),
        )
        .subscribe();
    });
    return () => {
      cancelled = true;
      if (channel) supabase.removeChannel(channel);
    };
  }, [qc, qrKey[1]]);

  return query;
}

export function useCreateQr() {
  const qc = useQueryClient();
  const { qrKey } = useKeys();
  return useMutation({
    mutationFn: async ({ url, dynamic }: { url: string; dynamic: boolean }): Promise<QrItem> => {
      const { data, error } = await sqr().from("sqr_codes").insert({ url, dynamic }).select("id,url,created_at,slug,dynamic").single();
      if (error) throw error;
      return data;
    },
    onSuccess: (item) => {
      qc.setQueryData<QrItem[]>(qrKey, (old) => [item, ...(old ?? []).filter((i) => i.id !== item.id)]);
    },
  });
}

export function useDeleteQr() {
  const qc = useQueryClient();
  const { qrKey } = useKeys();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await sqr().from("sqr_codes").delete().eq("id", id);
      if (error) throw error;
      return id;
    },
    onSuccess: (id) => { qc.setQueryData<QrItem[]>(qrKey, (old) => (old ?? []).filter((i) => i.id !== id)); void qc.invalidateQueries({ queryKey: ["skyqrcode", qrKey[1], "scans"] }); },
  });
}

/** Scans des 90 derniers jours, rafraîchis toutes les 15 s. */
export function useScans() {
  const { scansKey } = useKeys();
  return useQuery({
    queryKey: scansKey,
    refetchInterval: 15000,
    queryFn: async (): Promise<QrScan[]> => {
      const since = new Date(Date.now() - 90 * 86400000).toISOString();
      const { data, error } = await sqr()
        .from("sqr_scans")
        .select("id,qr_id,scanned_at,device,os,browser,country")
        .gte("scanned_at", since)
        .order("scanned_at", { ascending: false })
        .limit(5000);
      if (error) throw error;
      return data;
    },
  });
}
