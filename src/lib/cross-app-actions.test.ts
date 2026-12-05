import { beforeEach, describe, expect, it, vi } from 'vitest';
import { webcrypto } from 'node:crypto';
import type { Action, Ctx } from './assistant-apps.server';

const state = vi.hoisted(() => ({ claims: new Map<string, { status: string; result?: unknown }>(), rpc: vi.fn() }));
vi.mock('@/integrations/supabase/client.server', () => ({ supabaseAdmin: { rpc: state.rpc } }));
vi.mock('./google-tools.server', () => ({ buildAllTools: () => ({}) }));
vi.mock('./assistant-sky-actions.server', () => ({ skyActions: {} }));
vi.mock('./assistant-workflow-actions.server', () => ({ workflowActions: {} }));
vi.mock('./assistant-tep-actions.server', () => ({ tepActions: {} }));
vi.mock('./assistant-lab-operations.server', () => ({ labOperations: {} }));
vi.mock('./assistant-support-actions.server', () => ({ supportActions: {} }));
vi.mock('./assistant-commerce-actions.server', () => ({ commerceActions: {} }));
vi.mock('./assistant-more-actions.server', () => ({ moreActions: {} }));
vi.mock('@/guny/lib/ai-model.server', () => ({ resolveGunyAiModel: async () => 'fixture-model' }));
vi.mock('@/guny/lib/ai.server', () => ({ runDesignModel: async () => ({ design: {} }) }));
vi.mock('@/guny/lib/template-generation.server', () => ({ saveGeneratedDesign: async () => {} }));
import { bridgeActions } from './assistant-bridge-actions.server';
import { crossActions } from './assistant-cross-actions.server';
import { buildLabAgentTools, runAppAction, scopedClient } from './assistant-apps.server';

const userId = '11111111-1111-4111-8111-111111111111';
const otherId = '22222222-2222-4222-8222-222222222222';
const rowId = '33333333-3333-4333-8333-333333333333';
const otherRowId = '44444444-4444-4444-8444-444444444444';
const iso = '2026-12-08T10:00:00+04:00';
type Row = Record<string, any>;
const inputs: Record<string, Row> = {
  skycloud__recuperer_fichier: { file_id: rowId }, skydoc__exporter_vers_skycloud: { document_id: rowId },
  skytab__ajouter_lignes: { tableur: rowId, lignes: [['lead', '']] },
  crm__creer_ou_maj_opportunite: { name: 'Prospect' }, crm__trouver_ou_creer_contact: { name: 'Alice' },
  noject__changer_statut_tache: { tache: rowId, statut: 'termine', note: 'Livré' },
  tep__synchroniser_vers_projet: { titre: 'Nouvelle tâche', projet: 'Projet' },
  cml__programmer_post: { content: 'Publication', scheduled_at: iso }, cml__generer_visuel: { prompt: 'Visuel' },
  smartteams__notifier_equipe: { titre: 'Alerte', message: 'Rapport prêt' },
  smartteams__demander_approbation: { action_attendue: 'Publier', payload: { titre: 'Rapport' } },
  kooky__enrichir_entreprise: { nom_entreprise: 'Acme' }, pulse__analyser_kpis: {},
  lab__rapport_vers_skycloud: { titre: 'Rapport', contenu: 'Résultats' },
  tableau_blanc__ecrire: { cle: 'contexte', valeur: { leads: [1, 2] } }, tableau_blanc__lire: {},
  web__rechercher: { requete: 'Acme' }, web__extraire_contenu: { url: 'https://example.com' },
  studio__generer_asset: { type: 'audio_note', titre: 'Script', contenu: 'Texte' },
  guny__generer_modele_email: { name: 'Modèle', instruction: 'Rédiger une invitation' },
  skytalky__poster_message: { canal: rowId, message: 'Bonjour' }, skytalky__repondre_fil: { message_id: rowId, message: 'Réponse' },
  sendy__preparer_brouillon_email: { to: 'alice@example.com', subject: 'Objet', body: 'Bonjour' },
  calendsky__trouver_disponibilites: {},
  bizcontacts__lier_vers_crm_ou_odoo: { contact_id: rowId, app_slug: 'kooky', table: 'ky_leads', target_id: rowId },
  bizcontacts__mettre_a_jour_statut: { contact_id: rowId, statut: 'prospect', score: 50, note: 'À rappeler' },
  kooky__convertir_lead_en_contact: { lead_id: rowId },
  pulsesupport__creer_rappel_dans_calendsky: { call_id: rowId, debut: iso },
  dnamuse__extraire_charte_marque: { marque: rowId },
  cml__programmer_post_avec_image: { content: 'Publication', scheduled_at: iso, image_url: 'https://example.com/image.jpg' },
  pageweaver__injecter_contenu_section: { projet: rowId, texte_actuel: 'Ancien', nouveau_texte: '' },
  skyvente__generer_facture_depuis_devis: { document_id: rowId }, caisse__synthese_journaliere_caisse: {},
  skycomptable__rapprocher_facture_bancaire: { company_id: rowId }, skytab__lire_tableau_complet: { tableur: rowId },
  skydoc__generer_compte_rendu: { titre: 'Compte rendu', sections: [{ titre: 'Décisions', contenu: 'Validé' }] },
  ecoflux__declencher_etape_processus: { processus_id: rowId },
};
const reads = new Set(['skycloud__recuperer_fichier', 'pulse__analyser_kpis', 'tableau_blanc__lire', 'web__rechercher', 'web__extraire_contenu', 'calendsky__trouver_disponibilites', 'dnamuse__extraire_charte_marque', 'caisse__synthese_journaliere_caisse', 'skycomptable__rapprocher_facture_bancaire', 'skytab__lire_tableau_complet']);
const definitions = [bridgeActions, crossActions].flatMap(group => Object.entries(group).flatMap(([app, actions]) => Object.entries(actions).map(([name, def]) => ({ app, name, operation: `${app}__${name}`, def }))));
function definition(operation: string): Action {
  const found = definitions.find(item => item.operation === operation);
  if (!found) throw new Error(operation);
  return found.def;
}
function harness(overrides: Record<string, Row[]> = {}) {
  const ordinary = { id: rowId, user_id: userId, name: 'Projet', title: 'Document', status: 'draft', content: '<p>Texte</p>', data_text: 'nom\nAlice', page_html: '<p>Ancien</p>', notes: '', company_name: 'Acme', type: 'quote', total_ttc: 120, start_at: iso, end_at: iso };
  const tables: Record<string, Row[]> = Object.fromEntries(['skydoc_documents', 'skytab_sheets', 'noject_projects', 'noject_tasks', 'cml_posts', 'biz_contacts', 'ky_leads', 'dna_brands', 'pw_projects', 'sv_documents', 'eco_processes'].map(table => [table, [{ ...ordinary }]]));
  tables['skt_channels'] = [{ id: rowId, name: 'Général', created_by: otherId }];
  tables['skt_channel_members'] = [{ id: rowId, user_id: userId, channel_id: rowId }];
  tables['skt_messages'] = [{ id: rowId, user_id: otherId, channel_id: rowId, parent_id: null }];
  tables['pst_calls'] = [{ id: rowId, owner_id: userId, customer_name: 'Alice', ai_summary: 'Rappel' }];
  tables['skc_company_memberships'] = [{ id: rowId, company_id: rowId, user_id: userId, status: 'active' }];
  tables['skc_invoice_documents'] = [{ id: rowId, company_id: rowId, invoice_number: 'F001', total: 100, status: 'posted' }];
  tables['skc_payments'] = [{ id: rowId, company_id: rowId, invoice_id: rowId, amount: 40, status: 'paid' }];
  tables['pls_kpi_snapshots'] = [{ id: rowId, user_id: userId, data: { ca: 42 } }];
  tables['skycloud_files'] = [{ id: rowId, user_id: userId, name: 'Rapport.md', mime_type: 'text/markdown', storage_path: `${userId}/report`, deleted_at: null, encrypted: false }];
  Object.assign(tables, structuredClone(overrides));
  const writes: { table: string; row: Row }[] = [];
  const queries: { table: string; filters: [string, unknown][] }[] = [];
  const storage = { upload: vi.fn(async () => ({ error: null })), remove: vi.fn(async () => ({ error: null })), download: vi.fn(async () => ({ data: new Blob(['Rapport']), error: null })), createSignedUrl: vi.fn(async () => ({ data: { signedUrl: 'https://example.com/file' }, error: null })) };
  const db = { storage: { from: () => storage }, from(table: string) {
    let mode = 'read', payload: Row = {}, single = false, limit = Infinity;
    const filters: [string, unknown][] = [], checks: ((row: Row) => boolean)[] = [];
    queries.push({ table, filters });
    const q = {
      select: () => q, insert: (row: Row) => { mode = 'insert'; payload = row; return q; },
      update: (row: Row) => { mode = 'update'; payload = row; return q; },
      eq: (key: string, value: unknown) => { filters.push([key, value]); checks.push(row => row[key] === value); return q; },
      is: (key: string, value: unknown) => { checks.push(row => (row[key] ?? null) === value); return q; },
      in: (key: string, values: unknown[]) => { filters.push([key, values]); checks.push(row => values.includes(row[key])); return q; },
      ilike: (key: string, value: string) => { checks.push(row => String(row[key] ?? '').toLowerCase().includes(value.replace(/[%\\]/g, '').toLowerCase())); return q; },
      or: () => q, order: () => q, gt: () => q, lt: () => q, gte: () => q,
      limit: (value: number) => { limit = value; return q; }, single: () => { single = true; return q; }, maybeSingle: () => { single = true; return q; },
      then: (resolve: (value: unknown) => unknown) => {
        const rows = tables[table] ??= [];
        if (mode === 'insert') { const row = { id: crypto.randomUUID(), ...payload }; rows.push(row); writes.push({ table, row }); }
        const found = mode === 'insert' ? rows.slice(-1) : rows.filter(row => checks.every(check => check(row))).slice(0, limit);
        if (mode === 'update') found.forEach(row => { Object.assign(row, payload); writes.push({ table, row: { ...row } }); });
        return Promise.resolve(resolve({ data: single ? found[0] ?? null : found, error: null }));
      },
    };
    return q;
  } };
  return { ctx: { db: db as unknown as Ctx['db'], userId }, tables, writes, queries, storage };
}
beforeEach(() => {
  vi.stubGlobal('crypto', webcrypto);
  state.claims.clear(); state.rpc.mockReset();
  state.rpc.mockImplementation(async (name: string, params: Record<string, unknown>) => {
    const key = `${params['p_user_id']}:${params['p_operation']}:${params['p_fingerprint']}`;
    if (name === 'lab_claim_tool_execution') {
      const old = state.claims.get(key);
      if (old) return { data: old.status === 'succeeded' ? { state: 'replay', result: old.result } : { state: 'blocked' }, error: null };
      state.claims.set(key, { status: 'running' });
      return { data: { state: 'execute', token: rowId }, error: null };
    }
    state.claims.set(key, { status: String(params['p_status']), result: params['p_result'] });
    return { data: true, error: null };
  });
  vi.stubGlobal('fetch', vi.fn(async () => new Response('<html><title>Acme</title><p>Texte</p></html>')));
});

describe('Lot 2 input contracts', () => {
  it.each(definitions)('$operation keeps its valid input and rejects unknown parameters', ({ operation, def }) => {
    const input = inputs[operation];
    expect(input).toBeDefined();
    expect(def.input.safeParse(input).success).toBe(true);
    expect(def.input.safeParse({ ...input, user_id: otherId }).success).toBe(false);
  });
  it('rejects empty required text, invalid email, UUID, date and duration', () => {
    expect(definition('sendy__preparer_brouillon_email').input.safeParse({ to: 'invalid', subject: 'Objet', body: 'Texte' }).success).toBe(false);
    expect(definition('skydoc__generer_compte_rendu').input.safeParse({ titre: '', sections: [] }).success).toBe(false);
    expect(definition('pulsesupport__creer_rappel_dans_calendsky').input.safeParse({ call_id: 'other', debut: iso }).success).toBe(false);
    expect(definition('cml__programmer_post').input.safeParse({ content: 'Texte', scheduled_at: '2026-02-30T10:00:00Z' }).success).toBe(false);
    expect(definition('caisse__synthese_journaliere_caisse').input.safeParse({ date: '2026-02-30' }).success).toBe(false);
    expect(definition('calendsky__trouver_disponibilites').input.safeParse({ duree_min: -1 }).success).toBe(false);
  });
  it('applies existing defaults and preserves intentional empty spreadsheet cells and replacement text', () => {
    expect(definition('calendsky__trouver_disponibilites').input.parse({})).toEqual({ duree_min: 60, jours: 7, nombre: 3, debut_heure: 9, fin_heure: 18 });
    expect(definition('pulsesupport__creer_rappel_dans_calendsky').input.parse({ call_id: rowId, debut: iso })).toMatchObject({ duree_min: 15 });
    expect(definition('skytab__ajouter_lignes').input.parse(inputs['skytab__ajouter_lignes'])).toMatchObject({ lignes: [['lead', '']] });
    expect(definition('pageweaver__injecter_contenu_section').input.parse(inputs['pageweaver__injecter_contenu_section'])).toMatchObject({ nouveau_texte: '' });
  });
  it('registry rejects malformed optional dates instead of silently discarding them', async () => {
    const h = harness();
    expect(await runAppAction(h.ctx, 'tep', 'synchroniser_vers_projet', { titre: 'Tâche', projet: 'Projet', echeance: 'invalid' })).toHaveProperty('error');
    expect(h.writes).toHaveLength(0);
  });
  it('exposes every lot 2 action through the shared agent catalogue', () => {
    const tools = buildLabAgentTools([...new Set(definitions.map(item => item.app))]);
    for (const { operation } of definitions) expect(tools.some(tool => tool.name === operation)).toBe(true);
  });
});

describe('Lot 2 durable replay protection', () => {
  it.each(definitions.filter(item => !reads.has(item.operation)))('$operation writes only once through the registered execution path', async ({ app, name, operation }) => {
    const h = harness();
    const first = await runAppAction(h.ctx, app, name, inputs[operation]);
    expect(first).not.toHaveProperty('error');
    const count = h.writes.length;
    expect(count).toBeGreaterThan(0);
    expect(await runAppAction(h.ctx, app, name, inputs[operation])).toEqual(first);
    expect(h.writes).toHaveLength(count);
  });
  it('blocks concurrent duplicate writes', async () => {
    // Hold every journal "finish" until both calls have claimed, so the second one meets a running claim.
    const base = state.rpc.getMockImplementation()!;
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    let claims = 0;
    state.rpc.mockImplementation(async (name: string, params: Record<string, unknown>) => {
      if (name === 'lab_finish_tool_execution') await gate;
      const out = await base(name, params);
      if (name === 'lab_claim_tool_execution' && ++claims === 2) release();
      return out;
    });
    const h = harness();
    const input = inputs['skydoc__generer_compte_rendu'];
    const results = await Promise.all([runAppAction(h.ctx, 'skydoc', 'generer_compte_rendu', input), runAppAction(h.ctx, 'skydoc', 'generer_compte_rendu', input)]);
    expect(h.writes).toHaveLength(1);
    expect(results.some(result => result && typeof result === 'object' && 'error' in result)).toBe(true);
  });
  it('fails closed when Supabase replay protection is unavailable', async () => {
    state.rpc.mockResolvedValue({ data: null, error: { message: 'unavailable' } });
    const h = harness();
    expect(await runAppAction(h.ctx, 'sendy', 'preparer_brouillon_email', inputs['sendy__preparer_brouillon_email'])).toHaveProperty('error');
    expect(h.writes).toHaveLength(0);
  });
  it('does not store read-only results in the write replay journal', async () => {
    const h = harness();
    await definition('skycomptable__rapprocher_facture_bancaire').run(h.ctx, { company_id: rowId });
    await definition('skytab__lire_tableau_complet').run(h.ctx, { tableur: rowId });
    expect(state.rpc).not.toHaveBeenCalled();
  });
});

describe('Lot 2 isolation and shared access', () => {
  it('allows replying to another member in a shared channel, even through the legacy scoped client', async () => {
    const h = harness();
    const ctx = { ...h.ctx, db: scopedClient(h.ctx.db, userId) };
    const result = await definition('skytalky__repondre_fil').run(ctx, { message_id: rowId, message: 'Bonjour' });
    expect(result).toMatchObject({ channel_id: rowId, parent_id: rowId });
    expect(h.writes[0]?.row).toMatchObject({ user_id: userId, channel_id: rowId });
  });
  it('denies a foreign channel and message before posting', async () => {
    const h = harness({ skt_channel_members: [{ id: rowId, user_id: otherId, channel_id: rowId }] });
    await expect(definition('skytalky__repondre_fil').run(h.ctx, { message_id: rowId, message: 'Bonjour' })).rejects.toThrow('accessible');
    expect(h.writes).toHaveLength(0);
  });
  it('checks both ends of a contact link', async () => {
    const h = harness({ ky_leads: [{ id: rowId, user_id: otherId, company_name: 'Privé' }] });
    await expect(definition('bizcontacts__lier_vers_crm_ou_odoo').run(h.ctx, inputs['bizcontacts__lier_vers_crm_ou_odoo'])).rejects.toThrow('inaccessible');
    expect(h.writes).toHaveLength(0);
  });
  it('denies a foreign contact before creating a qualification note', async () => {
    const h = harness({ biz_contacts: [{ id: rowId, user_id: otherId }] });
    await expect(definition('bizcontacts__mettre_a_jour_statut').run(h.ctx, { contact_id: rowId, note: 'Note' })).rejects.toThrow('inaccessible');
    expect(h.writes).toHaveLength(0);
  });
  it('uses owner_id for PulseSupport and keeps the default 15-minute callback', async () => {
    const h = harness();
    await definition('pulsesupport__creer_rappel_dans_calendsky').run({ ...h.ctx, db: scopedClient(h.ctx.db, userId) }, { call_id: rowId, debut: iso });
    expect(h.writes[0]?.row).toMatchObject({ start_at: '2026-12-08T06:00:00.000Z', end_at: '2026-12-08T06:15:00.000Z', user_id: userId });
    expect(h.queries.find(query => query.table === 'pst_calls')?.filters).toContainEqual(['owner_id', userId]);
  });
  it('denies another owner’s PulseSupport call', async () => {
    const h = harness({ pst_calls: [{ id: rowId, owner_id: otherId }] });
    await expect(definition('pulsesupport__creer_rappel_dans_calendsky').run(h.ctx, { call_id: rowId, debut: iso })).rejects.toThrow('introuvable');
    expect(h.writes).toHaveLength(0);
  });
  it('requires active company membership and confines payments to that company', async () => {
    const h = harness({ skc_payments: [{ company_id: rowId, invoice_id: rowId, amount: 40, status: 'paid' }, { company_id: otherRowId, invoice_id: rowId, amount: 60, status: 'paid' }] });
    const result = await definition('skycomptable__rapprocher_facture_bancaire').run({ ...h.ctx, db: scopedClient(h.ctx.db, userId) }, { company_id: rowId });
    expect(result).toMatchObject({ factures: [{ paye: 40, reste_du: 60 }] });
    h.tables['skc_company_memberships'] = [{ company_id: rowId, user_id: userId, status: 'inactive' }];
    await expect(definition('skycomptable__rapprocher_facture_bancaire').run(h.ctx, { company_id: rowId })).rejects.toThrow('inaccessible');
  });
  it('denies attaching foreign optional references before inserting', async () => {
    const h = harness({ cml_posts: [{ id: rowId, user_id: otherId }] });
    await expect(definition('cml__generer_visuel').run(h.ctx, { prompt: 'Visuel', post_id: rowId })).rejects.toThrow('inaccessible');
    expect(h.writes).toHaveLength(0);
  });
  it('preserves absent patch fields instead of overwriting them with empty defaults', async () => {
    const h = harness({ crm_opportunities: [{ id: rowId, user_id: userId, name: 'Prospect', company: 'Acme', probability: 80 }] });
    await definition('crm__creer_ou_maj_opportunite').run(h.ctx, { name: 'Prospect' });
    expect(h.tables['crm_opportunities']?.[0]).toMatchObject({ company: 'Acme', probability: 80 });
  });
  it('requires ownership of a whiteboard routine and execution', async () => {
    const h = harness({ st_routines: [{ id: rowId, user_id: otherId }] });
    await expect(definition('tableau_blanc__ecrire').run(h.ctx, { cle: 'cibles', valeur: {}, routine_id: rowId })).rejects.toThrow('inaccessible');
    expect(h.writes).toHaveLength(0);
  });
});
