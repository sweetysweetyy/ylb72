import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck, CircleCheck, Info, TriangleAlert, X, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { supabase } from '@/integrations/supabase/client';
import { notificationDestination, notificationReadPatch } from './notification-state';
import './notifications.css';

export function NotificationBell({ userId, className = '' }: { userId: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const [limit, setLimit] = useState(30);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const qc = useQueryClient();
  const key = ['lab-notifications', userId];
  const count = useQuery({
    queryKey: [...key, 'count'],
    queryFn: async () => {
      const result = await supabase.from('st_notifications').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('status', 'unread');
      if (result.error) throw result.error;
      return result.count ?? 0;
    },
    refetchInterval: 60000,
  });
  const list = useQuery({
    queryKey: [...key, 'list', limit], enabled: open,
    queryFn: async () => {
      const result = await supabase.from('st_notifications').select('*').eq('user_id', userId).neq('status', 'archived').order('created_at', { ascending: false }).limit(limit);
      if (result.error) throw result.error;
      return result.data;
    },
    refetchInterval: 60000,
  });
  useEffect(() => {
    const refresh = () => { void qc.invalidateQueries({ queryKey: ['lab-notifications', userId] }); };
    const channel = supabase.channel(`lab-notifications-${userId}`).on('postgres_changes', { event: '*', schema: 'public', table: 'st_notifications', filter: `user_id=eq.${userId}` }, refresh).subscribe();
    const focus = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', focus);
    return () => { void supabase.removeChannel(channel); document.removeEventListener('visibilitychange', focus); };
  }, [qc, userId]);

  async function markRead(ids: string[], all = false) {
    setBusy(true); setError('');
    try {
      const patch = notificationReadPatch(ids, all, new Date().toISOString());
      let query = supabase.from('st_notifications').update(patch.values).eq('user_id', userId).eq('status', 'unread');
      if (patch.ids) query = query.in('id', patch.ids);
      const result = await query;
      if (result.error) throw result.error;
      await qc.invalidateQueries({ queryKey: key });
      return true;
    } catch { setError('Impossible de marquer les notifications comme lues. Réessayez.'); return false; }
    finally { setBusy(false); }
  }

  const unread = count.data ?? 0;
  return <Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger asChild><Button variant="ghost" size="icon" className={`lab-notification-bell ${className}`} title="Notifications" aria-label={`Notifications${unread ? `, ${unread} non lues` : ''}`}>
      <Bell size={18} />{unread > 0 && <span className="lab-notification-badge" aria-hidden="true">{unread > 99 ? '99+' : unread}</span>}
    </Button></PopoverTrigger>
    <PopoverContent align="end" sideOffset={8} className="lab-theme lab-notification-panel" aria-label="Notifications">
      <header className="lab-notification-header"><h2>Notifications</h2><div className="flex items-center gap-1">
        <Button variant="ghost" size="icon" title="Tout marquer comme lu" aria-label="Tout marquer comme lu" disabled={busy || !unread} onClick={() => { void markRead([], true); }}><CheckCheck /></Button>
        <Button variant="ghost" size="icon" aria-label="Fermer les notifications" onClick={() => setOpen(false)}><X /></Button>
      </div></header>
      {(error || count.isError || list.isError) && <div className="lab-notification-error" role="alert">{error || 'Notifications indisponibles.'}<Button variant="ghost" size="sm" onClick={() => { setError(''); void qc.invalidateQueries({ queryKey: key }); }}><RefreshCw />Réessayer</Button></div>}
      {list.isPending ? <p className="lab-notification-empty" role="status">Chargement…</p> : !list.isError && !list.data?.length ? <p className="lab-notification-empty">Aucune notification pour le moment.</p> : <ul className="lab-notification-list">{list.data?.map(n => {
        const Icon = n.level === 'success' ? CircleCheck : n.level === 'warning' || n.level === 'critical' ? TriangleAlert : Info;
        const label = n.level === 'success' ? 'Succès' : n.level === 'warning' ? 'Avertissement' : n.level === 'critical' ? 'Critique' : 'Information';
        return <li key={n.id} className="lab-notification-item" data-unread={n.status === 'unread'}><Button variant="ghost" disabled={busy} onClick={async () => {
          if (n.status === 'unread' && !await markRead([n.id])) return;
          setOpen(false); window.location.assign(notificationDestination(n.action_url));
        }}><span className="lab-notification-icon" data-level={n.level}><Icon /></span><span className="lab-notification-copy"><strong>{n.title}</strong><p>{n.message}</p><small>{label} · {new Date(n.created_at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}{n.status === 'unread' ? ' · Non lue' : ''}</small></span></Button></li>;
      })}</ul>}
      {list.data?.length === limit && <footer className="lab-notification-footer"><Button variant="ghost" size="sm" onClick={() => setLimit(value => value + 30)}>Voir les précédentes</Button></footer>}
    </PopoverContent>
  </Popover>;
}