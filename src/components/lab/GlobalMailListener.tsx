import { useEffect, useState } from 'react';
import { useRouter } from '@tanstack/react-router';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { createMailChime } from './mail-chime';
import { createMailNoticeFilter, type MailNotice } from './mail-notice';

/** One account-scoped listener survives navigation across all Laboratory apps. */
export function GlobalMailListener() {
  const [userId, setUserId] = useState<string | null>(null);
  const router = useRouter();

  useEffect(() => {
    let mounted = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (mounted) setUserId(data.session?.user.id ?? null);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (mounted) setUserId(session?.user.id ?? null);
    });
    return () => {
      mounted = false;
      data.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    let polling = false;
    let since = new Date().toISOString();
    const accept = createMailNoticeFilter(userId, Date.parse(since));
    const chime = createMailChime();
    const unlock = () => chime.unlock();
    document.addEventListener('pointerdown', unlock);
    document.addEventListener('keydown', unlock);

    const notify = (mail: Partial<MailNotice>) => {
      if (!active || !accept(mail)) return;
      chime.play();
      toast(mail.from_name || mail.from_address || 'Nouveau mail', {
        id: `incoming-mail-${mail.id}`,
        description: mail.subject || '(sans objet)',
        action: { label: 'Ouvrir Sendy', onClick: () => { void router.navigate({ to: '/sendy' }); } },
      });
    };
    const channel = supabase.channel(`global-mail-${userId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'sendy_mail_messages', filter: `user_id=eq.${userId}` }, payload => notify(payload.new))
      .subscribe();

    // Lightweight fallback when Realtime is unavailable; never replay pre-session mail.
    const poll = async () => {
      if (!active || polling) return;
      polling = true;
      try {
        const result = await supabase.from('sendy_mail_messages')
          .select('id,user_id,folder,created_at,from_name,from_address,subject')
          .eq('user_id', userId).eq('folder', 'inbox').gte('created_at', since)
          .order('created_at', { ascending: true }).limit(100);
        if (!active || result.error) return;
        for (const mail of result.data) notify(mail);
        const last = result.data.at(-1);
        if (last?.created_at) since = last.created_at;
      } catch { /* Reconnect on the next interval or visibility change. */ }
      finally { polling = false; }
    };
    const interval = window.setInterval(() => { void poll(); }, 15_000);
    const onFocus = () => { if (document.visibilityState === 'visible') void poll(); };
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      active = false;
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onFocus);
      document.removeEventListener('pointerdown', unlock);
      document.removeEventListener('keydown', unlock);
      chime.close();
      void supabase.removeChannel(channel);
    };
  }, [userId, router]);

  return null;
}