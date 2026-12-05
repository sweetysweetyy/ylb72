import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { QRCodeSVG } from './Qr';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { ArrowLeft, Download, Loader2, QrCode, MousePointer2, Link2, Activity } from 'lucide-react';
import { Button } from './Button';
import { getAnalytics } from '@/skylynk/lib/analytics.functions';
import { dailySeries } from '@/skylynk/lib/analytics-schema';
import { qrUrl } from '@/skylynk/lib/link-schema';
import type { SlLink as ShortLink } from '@/skylynk/types';
const deviceNames: Record<string, string> = { mobile: 'Mobile', desktop: 'Ordinateur', tablet: 'Tablette', unknown: 'Non identifié' };
export function AnalyticsPanel({ links, linkId, userId, origin, onSelect }: { links: ShortLink[]; linkId: string | null; userId: string; origin: string; onSelect: (id: string | null) => void }) {
  const [days, setDays] = useState<7 | 30>(7);
  const fetchAnalytics = useServerFn(getAnalytics);
  const qrRef = useRef<HTMLDivElement>(null);
  const query = useQuery({ queryKey: ['skylynk-analytics', userId, linkId, days], queryFn: () => fetchAnalytics({ data: { days, linkId } }), refetchInterval: 30000 });
  const selected = links.find((link) => link.id === linkId);
  const data = query.data;
  const total = (data?.qr ?? 0) + (data?.direct ?? 0);
  const series = dailySeries(data?.daily ?? [], days);
  const start = series[0]?.day ?? '';
  const scopedLinks = selected ? [selected] : links;
  const created = scopedLinks.filter((link) => link.created_at.slice(0, 10) >= start);
  const peak = series.reduce((best, row) => row.qr + row.direct > best.qr + best.direct ? row : best, series[0] ?? { label: '', qr: 0, direct: 0 });
  const journal = [
    ...(data?.recent ?? []).map((visit, index) => ({ key: `visit-${index}`, title: links.find((link) => link.id === visit.link_id)?.title ?? 'Lien', label: visit.source === 'qr' ? 'Ouverture QR' : 'Clic direct', time: visit.created_at, id: visit.link_id, device: deviceNames[visit.device] ?? 'Non identifié' })),
    ...created.slice(0, 10).map((link) => ({ key: link.id, title: link.title, label: 'Lien créé', time: link.created_at, id: link.id, device: '' })),
  ].sort((a, b) => b.time.localeCompare(a.time)).slice(0, 15);
  function downloadQr() {
    const svg = qrRef.current?.querySelector('svg');
    if (!svg || !selected) return;
    const clone = svg.cloneNode(true) as SVGElement;
    clone.querySelector('path:first-child')?.setAttribute('fill', 'white');
    clone.querySelector('path:last-child')?.setAttribute('fill', 'black');
    const blobUrl = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], { type: 'image/svg+xml' }));
    const anchor = document.createElement('a'); anchor.href = blobUrl; anchor.download = `qr-${selected.code}.svg`; anchor.click();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
  }
  return <section className="analytics" aria-label="Statistiques des liens">
    <header className="analytics-header"><div>{linkId && <Button variant="ghost" className="back-overview" onClick={() => onSelect(null)}><ArrowLeft />Vue globale</Button>}<h1>{selected?.title ?? (linkId ? 'Statistiques du lien' : 'Votre activité')}</h1><p>{selected ? `/skylynk-r/${selected.code}` : `${links.length} lien${links.length > 1 ? 's' : ''} · ${links.reduce((sum, link) => sum + link.clicks, 0)} ouvertures cumulées`}</p></div>
      <div className="period-control" role="group" aria-label="Période"><Button variant={days === 7 ? 'glass' : 'ghost'} aria-pressed={days === 7} onClick={() => setDays(7)}>7 jours</Button><Button variant={days === 30 ? 'glass' : 'ghost'} aria-pressed={days === 30} onClick={() => setDays(30)}>30 jours</Button></div>
    </header>
    {query.isPending ? <div className="analytics-loading"><Loader2 className="animate-spin" aria-label="Chargement des statistiques" /></div> : query.isError ? <div role="alert" className="error-message">{query.error.message}<Button variant="glass" onClick={() => void query.refetch()}>Réessayer</Button></div> : <>
      <div className="kpi-grid">
        <article className="kpi"><QrCode /><span>Ouvertures QR</span><strong data-testid="qr-total">{data?.qr ?? 0}</strong></article>
        <article className="kpi"><MousePointer2 /><span>Clics directs</span><strong data-testid="direct-total">{data?.direct ?? 0}</strong></article>
        <article className="kpi"><Activity /><span>Part des QR</span><strong>{total ? Math.round((data?.qr ?? 0) / total * 100) : 0}<small> %</small></strong></article>
        <article className="kpi"><Link2 /><span>Liens créés</span><strong>{created.length}</strong></article>
      </div>
      <div className="analytics-chart-section"><div className="section-heading"><h2>Évolution des ouvertures</h2><div className="chart-legend"><span className="qr-legend">QR</span><span className="direct-legend">Direct</span></div></div>
        <div className="activity-chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={series} margin={{ top: 8, right: 5, left: -25, bottom: 0 }}><CartesianGrid stroke="var(--border)" vertical={false} /><XAxis dataKey="label" tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }} axisLine={false} tickLine={false} minTickGap={24} /><YAxis allowDecimals={false} tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }} axisLine={false} tickLine={false} /><Tooltip content={({ active, payload, label }) => active && payload?.length ? <div className="chart-tooltip"><strong>{label}</strong>{payload.map((entry) => <div key={String(entry.dataKey)}>{entry.name} : {entry.value}</div>)}</div> : null} /><Bar dataKey="qr" name="QR" fill="var(--analytics-qr)" radius={[3, 3, 0, 0]} maxBarSize={26} isAnimationActive={false} /><Bar dataKey="direct" name="Direct" fill="var(--analytics-direct)" radius={[3, 3, 0, 0]} maxBarSize={26} isAnimationActive={false} /></BarChart></ResponsiveContainer></div>
        <p className="analytics-caption">{total ? `Pic : ${peak.label} · ${peak.qr + peak.direct} ouvertures` : 'Aucune ouverture sur cette période'} · Jours en UTC</p>
      </div>
      <div className="analytics-columns"><section className="analytics-breakdown"><h2>{selected ? 'Ce QR code' : 'Liens les plus actifs'}</h2>
        {selected ? <div className="detail-qr"><div className="qr-box" ref={qrRef}><QRCodeSVG value={qrUrl(origin, selected.code)} size={104} className="qr-art" /></div><Button variant="glass" onClick={downloadQr}><Download />Télécharger</Button><span>{selected.clicks} ouvertures cumulées</span></div> : data?.ranking.length ? data.ranking.map((item) => <Button variant="ghost" className="ranking-row" key={item.link_id} onClick={() => onSelect(item.link_id)}><span>{links.find((link) => link.id === item.link_id)?.title ?? 'Lien'}</span><strong>{item.count}</strong></Button>) : <p className="analytics-empty">Aucun lien visité</p>}
        <h2 className="devices-heading">Appareils</h2>{data?.devices.length ? data.devices.map((item) => <div className="device-row" key={item.device}><span>{deviceNames[item.device]}</span><meter value={item.count} max={total} aria-label={deviceNames[item.device]} /><strong>{Math.round(item.count / total * 100)} %</strong></div>) : <p className="analytics-empty">Aucune donnée</p>}
      </section><section className="activity-journal"><h2>Activité récente</h2>{journal.length ? journal.map((item) => <Button variant="ghost" className="journal-row" key={item.key} onClick={() => onSelect(item.id)}><div><strong>{item.title}</strong><span>{item.label}{item.device ? ` · ${item.device}` : ''}</span></div><time dateTime={item.time}>{new Date(item.time).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</time></Button>) : <p className="analytics-empty">Aucune activité sur cette période</p>}</section></div>
      <p className="analytics-caption">Suivi détaillé depuis le 4 décembre 2026 · Sans identification des visiteurs</p>
    </>}
  </section>;
}