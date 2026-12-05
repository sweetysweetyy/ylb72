import { Link } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { QRCodeSVG } from './Qr';
import { Menu, Link2, Search, X, Copy, Check, Download, LogOut, Loader2 } from 'lucide-react';
import { Button } from './Button';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { sl } from '@/skylynk/lib/db';
import { linkSchema, shortUrl, qrUrl } from '@/skylynk/lib/link-schema';
import { createLink } from '@/skylynk/lib/links.functions';
import { AnalyticsPanel } from './AnalyticsPanel';
import type { SlLink as ShortLink } from '@/skylynk/types';
function useTypedUrl() {
  const [text, setText] = useState('');
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setText('https://www.exemple.fr/votre-longue-url'); return; }
    const examples = ['https://www.exemple.fr/article/2026/une-belle-decouverte', 'https://www.exemple.fr/portfolio/mon-prochain-projet'];
    let i = 0, count = 0, deleting = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const example = examples[i % examples.length] ?? '';
      count += deleting ? -1 : 1;
      setText(example.slice(0, count));
      let delay = deleting ? 25 : 65;
      if (count === example.length) { deleting = true; delay = 1800; }
      if (count === 0) { deleting = false; i++; delay = 700; }
      timer = setTimeout(tick, delay);
    };
    timer = setTimeout(tick, 500);
    return () => clearTimeout(timer);
  }, []);
  return text;
}
function ago(value: string) {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60000));
  if (minutes < 1) return 'À l’instant';
  if (minutes < 60) return `Il y a ${minutes} min`;
  if (minutes < 1440) return `Il y a ${Math.floor(minutes / 60)} h`;
  if (minutes < 2880) return 'Hier';
  return new Date(value).toLocaleDateString('fr-FR');
}

export function LinkWorkspace({ analytics = false, initialLinkId = null }: { analytics?: boolean; initialLinkId?: string | null }) {
  const { user, loading } = useAuth();
  const ready = !loading;
  const [expanded, setExpanded] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(initialLinkId);
  const [customCode, setCustomCode] = useState('');
  const [url, setUrl] = useState('');
  const [origin, setOrigin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const qrRef = useRef<HTMLDivElement>(null);
  const placeholder = useTypedUrl();
  const create = useServerFn(createLink);
  const queryClient = useQueryClient();
  const queryKey = ['skylynk-links', user?.id];
  useEffect(() => { setOrigin(window.location.origin); if (window.innerWidth <= 700) setExpanded(false); }, []);
  const linksQuery = useQuery({ queryKey, enabled: !!user, queryFn: async () => {
    const all: ShortLink[] = [];
    for (let offset = 0; ; offset += 1000) {
      const { data, error: fetchError } = await sl().from('sl_links').select('*').order('created_at', { ascending: false }).range(offset, offset + 999);
      if (fetchError) throw new Error('Votre historique n’a pas pu être chargé.');
      all.push(...data);
      if (data.length < 1000) break;
    }
    return all;
  } });
  useEffect(() => {
    if (!user) return;
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => { clearTimeout(timer); timer = setTimeout(() => { void queryClient.invalidateQueries({ queryKey: ['skylynk-links', user.id] }); void queryClient.invalidateQueries({ queryKey: ['skylynk-analytics', user.id] }); }, 150); };
    const channel = supabase.channel(`skylynk-links-${user.id}-${crypto.randomUUID()}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'sl_links', filter: `user_id=eq.${user.id}` }, refresh)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'sl_links', filter: `user_id=eq.${user.id}` }, refresh)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'sl_visits', filter: `user_id=eq.${user.id}` }, refresh).subscribe();
    return () => { clearTimeout(timer); void supabase.removeChannel(channel); };
  }, [user?.id, queryClient]);
  const links = linksQuery.data ?? [];
  const selected = links.find((link) => link.id === selectedId) ?? links[0];
  const selectedUrl = selected ? shortUrl(origin, selected.code) : '';
  async function generate(event: FormEvent) {
    event.preventDefault();
    if (!user || busy) return;
    setError('');
    const parsed = linkSchema.safeParse({ url, customCode, title: (() => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } })() });
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? 'Entrez une URL valide.'); return; }
    if (parsed.data.url.startsWith(`${origin}/skylynk-r/`)) { setError('Ce lien est déjà raccourci.'); return; }
    setBusy(true);
    try {
      const link = await create({ data: parsed.data });
      queryClient.setQueryData<ShortLink[]>(queryKey, (previous) => [link, ...(previous ?? []).filter((row) => row.id !== link.id)]);
      setSelectedId(link.id);
      setUrl('');
      setCustomCode('');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'La génération a échoué.'); }
    finally { setBusy(false); }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(selectedUrl); setCopied(true); setTimeout(() => setCopied(false), 1800); }
    catch { setError('La copie est indisponible. Sélectionnez le lien pour le copier.'); }
  }
  function download() {
    const svg = qrRef.current?.querySelector('svg');
    if (!svg || !selected) return;
    const clone = svg.cloneNode(true) as SVGElement;
    clone.querySelector('path:first-child')?.setAttribute('fill', 'white');
    clone.querySelector('path:last-child')?.setAttribute('fill', 'black');
    const blob = new Blob([new XMLSerializer().serializeToString(clone)], { type: 'image/svg+xml' });
    const blobUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a'); anchor.href = blobUrl; anchor.download = `qr-${selected.code}.svg`; anchor.click();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
  }
  async function rename(link: ShortLink, title: string) {
    const parsed = linkSchema.shape.title.safeParse(title);
    if (!parsed.success || title === link.title) return;
    const { error: updateError } = await sl().from('sl_links').update({ title: parsed.data }).eq('id', link.id);
    if (updateError) setError('Le titre n’a pas pu être enregistré.');
    else void queryClient.invalidateQueries({ queryKey });
  }
  return <div className="app-surface">
    {user && expanded && <div className="sidebar-backdrop" onClick={() => setExpanded(false)} />}
    {user && <aside className={`sidebar ${expanded ? '' : 'collapsed'}`} aria-label="Historique des liens">
      <div className="sidebar-header"><Button variant="ghost" size="icon" title={expanded ? 'Replier le volet' : 'Ouvrir le volet'} aria-label={expanded ? 'Replier le volet' : 'Ouvrir le volet'} onClick={() => setExpanded(!expanded)}><Menu /></Button></div>
      {expanded && <div className="sidebar-body">
        <div className="all-links"><Link2 /><span>Tous les liens</span><span className="link-count">{links.length}</span></div>
        <label className="search-field"><Search /><input aria-label="Rechercher un lien" placeholder="Rechercher..." value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        <div className="history">
          {links.filter((link) => link.title.toLowerCase().includes(search.toLowerCase())).map((link) => <div key={link.id} className={`history-row ${selected?.id === link.id ? 'selected' : ''}`}>
            <Button variant="ghost" className="history-select" onClick={() => { setSelectedId(link.id); if (window.innerWidth <= 700) setExpanded(false); }}><div className="min-w-0 w-full"><span className="history-title">{link.title}</span><span className="history-url">{origin ? new URL(origin).host : ''}/skylynk-r/{link.code}</span><span className="history-date">{ago(link.created_at)}</span></div></Button>
            <Button variant="glass" className="mini-qr" title={`QR code de ${link.title}`} aria-label={`QR code de ${link.title}`} onClick={() => { setSelectedId(link.id); if (window.innerWidth <= 700) setExpanded(false); }}><QRCodeSVG value={qrUrl(origin, link.code)} size={22} className="qr-art" /></Button>
          </div>)}
          {user && !links.length && !linksQuery.isLoading && <div className="empty-history">Aucun lien pour le moment</div>}
          {linksQuery.isError && <div className="error-message">{linksQuery.error.message}<Button variant="ghost" onClick={() => void linksQuery.refetch()}>Réessayer</Button></div>}
        </div>
      </div>}
    </aside>}
    {user && <div className="top-controls"><nav className="view-switch" aria-label="Vues"><Button asChild variant={!analytics ? "glass" : "ghost"}><Link to="/skylynk/dashboard">Générateur</Link></Button><Button asChild variant={analytics ? "glass" : "ghost"}><Link to="/skylynk/analytics" search={{}}>Analytique</Link></Button></nav><div className="account-area"><Button variant="ghost" className="account-button" aria-label="Mon compte" title="Mon compte" onClick={() => setAccountOpen(!accountOpen)}>{user?.email?.charAt(0).toUpperCase() ?? 'U'}</Button>{accountOpen && <div className="account-menu"><div className="account-email">{user?.email ?? 'Non connecté'}</div>{user && <Button variant="ghost" onClick={() => { void supabase.auth.signOut(); setAccountOpen(false); setSelectedId(null); }}><LogOut />Se déconnecter</Button>}</div>}</div>
    </div>}
    <main className={`workspace ${!user ? 'signed-out' : expanded ? '' : 'wide'} ${analytics && user ? 'analytics-workspace' : ''}`}>
      {!ready ? <div className="shortener auth-panel"><Loader2 className="animate-spin mx-auto" aria-label="Chargement" /></div> : !user ? null : analytics ? <AnalyticsPanel links={links} linkId={selectedId} userId={user.id} origin={origin} onSelect={setSelectedId} /> : <section className="shortener" aria-label="Raccourcir une URL">
        <form onSubmit={generate}>
          <div className="url-field"><Link2 /><input type="text" inputMode="url" aria-label="URL à raccourcir" value={url} onChange={(event) => setUrl(event.target.value)} placeholder={placeholder} maxLength={4096} autoComplete="off" required /><Button type="button" variant="ghost" size="icon" aria-label="Effacer l’URL" title="Effacer l’URL" onClick={() => setUrl('')}><X /></Button></div>
          <label className="custom-link-field"><span>/skylynk-r/</span><input aria-label="Nom du lien personnalisé" placeholder="Nom personnalisé (facultatif)" value={customCode} onChange={(event) => setCustomCode(event.target.value)} maxLength={48} autoComplete="off" /></label>
          <Button type="submit" variant="holographic" className="generate" disabled={busy}>{busy && <Loader2 className="animate-spin" />}{busy ? 'Génération...' : 'Générer'}</Button>
        </form>
        {error && <p className="error-message" role="alert">{error}</p>}
        {selected && <div className="result">
          <div className="result-info"><div className="short-link-field"><a href={selectedUrl} target="_blank" rel="noreferrer">{selectedUrl.replace(/^https?:\/\//, '')}</a><Button variant="glass" size="icon" onClick={() => void copy()} aria-label={copied ? 'Lien copié' : 'Copier le lien'} title={copied ? 'Copié' : 'Copier'}>{copied ? <Check /> : <Copy />}</Button></div>
            <input className="link-title-input" key={selected.id + selected.title} defaultValue={selected.title} maxLength={120} aria-label="Titre du lien" title="Titre du lien" onBlur={(event) => void rename(selected, event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
            <div className="stats"><div className="stat"><strong>{selected.clicks}</strong><span>{selected.clicks > 1 ? 'ouvertures' : 'ouverture'}</span></div><div className="stat"><strong>{new Date(selected.created_at).toDateString() === new Date().toDateString() ? 'Aujourd’hui' : new Date(selected.created_at).toLocaleDateString('fr-FR')}</strong><span>créé le</span></div><div className="stat"><strong>Aucune</strong><span>expiration</span></div></div>
            <Button asChild variant="ghost" className="link-analytics-button"><Link to="/skylynk/analytics" search={{ link: selected.id }}>Statistiques du lien</Link></Button>
          </div><div className="qr-section"><div className="qr-box" ref={qrRef}><QRCodeSVG value={selected ? qrUrl(origin, selected.code) : ''} size={104} level="M" className="qr-art" title={`QR code de ${selected.title}`} /></div><Button variant="glass" className="download-button" onClick={download}><Download />Télécharger</Button></div>
        </div>}
      </section>}
    </main>
  </div>;
}
