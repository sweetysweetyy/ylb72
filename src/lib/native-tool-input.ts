import { z } from 'zod';

const meanings: Record<string, string> = {
  name: 'Nom à afficher pour identifier cet élément', title: 'Titre à afficher pour identifier cet élément',
  description: 'Description détaillée à enregistrer', content: 'Contenu à enregistrer', brief: 'Consignes détaillées du brouillon',
  company: 'Nom de l’entreprise concernée', first_name: 'Prénom du contact', last_name: 'Nom de famille du contact',
  full_name: 'Nom complet de la personne', contact_name: 'Nom du contact commercial', customer_name: 'Nom du client de cette vente',
  email: 'Adresse e-mail de la personne', contact_email: 'Adresse e-mail du contact commercial',
  phone: 'Numéro de téléphone de la personne', contact_phone: 'Numéro de téléphone du contact commercial',
  role: 'Fonction de la personne dans son entreprise', notes: 'Notes complémentaires à conserver',
  project_id: 'Identifiant du projet Noject accessible auquel rattacher la tâche',
  opportunity_id: 'Identifiant de votre opportunité CRM à rattacher au contact',
  contact_id: 'Identifiant de votre contact Biz Contacts auquel rattacher cet élément',
  start_date: 'Date de début au format AAAA-MM-JJ', end_date: 'Date de fin au format AAAA-MM-JJ',
  due_date: 'Date d’échéance au format AAAA-MM-JJ', start_at: 'Début au format ISO 8601 avec fuseau',
  end_at: 'Fin au format ISO 8601 avec fuseau', due_at: 'Échéance au format ISO 8601 avec fuseau',
  next_followup_at: 'Prochaine relance au format ISO 8601 avec fuseau', scheduled_at: 'Publication prévue au format ISO 8601 avec fuseau',
  value_amount: 'Montant commercial attendu dans la devise du compte', amount: 'Montant de la vente dans la devise de la caisse',
  product_name: 'Nom du produit vendu', stage: 'Étape commerciale à enregistrer', status: 'Statut à enregistrer',
  context: 'Contexte de prospection pour cette personne', website: 'URL publique du site de la personne ou de l’entreprise',
  location: 'Lieu concerné', city: 'Ville concernée', met_context: 'Circonstances de rencontre du contact',
  headline: 'Intitulé professionnel du candidat', summary: 'Résumé du profil du candidat',
  angle: 'Angle éditorial de cette idée', hook: 'Accroche de cette idée', topic: 'Sujet du carrousel',
  idea: 'Idée détaillée à développer', sector: 'Secteur d’activité du projet',
  property_type: 'Type de bien immobilier', transaction: 'Nature de la transaction immobilière',
  surface: 'Surface du bien en mètres carrés', rooms: 'Nombre de pièces du bien', price: 'Prix du bien dans la devise du compte',
  width: 'Largeur du document en pixels', height: 'Hauteur du document en pixels', format_label: 'Nom du format du document',
};

/** Preserve parameter names and optionality; describe and validate their real roles. */
export function nativeCreateInput(schema: z.ZodObject<any>, label: string) {
  const shape: Record<string, z.ZodType> = {};
  for (const [key, original] of Object.entries(schema.shape as Record<string, z.ZodType>)) {
    const optional = original.isOptional();
    let field: z.ZodType = original;
    if (key.endsWith('_id')) field = z.string().uuid();
    else if (/email$/.test(key)) field = z.string().trim().email().max(320);
    else if (key === 'website') field = z.string().trim().url().max(2048).refine(v => /^https?:\/\//i.test(v));
    else if (/_date$/.test(key)) field = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v => {
      const d = new Date(`${v}T00:00:00Z`); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
    });
    else if (/_at$/.test(key)) field = z.iso.datetime({ offset: true });
    else if (original instanceof z.ZodString || (original instanceof z.ZodOptional && original.unwrap() instanceof z.ZodString)) field = z.string().trim().min(1).max(50000);
    if (optional && !field.isOptional()) field = field.optional();
    const meaning = meanings[key];
    if (!meaning) throw new Error(`Description métier manquante pour ${key}`);
    shape[key] = field.describe(`${meaning} pour ${label}${optional ? ' ; absent : non renseigné, défaut de l’application conservé' : ''}.`);
  }
  return z.object(shape).strict();
}

export const nativeListInput = z.object({
  recherche: z.string().trim().max(500).optional().describe('Texte à rechercher dans les résultats ; absent : aucun filtre texte.'),
  limite: z.number().int().min(1).max(50).default(20).describe('Nombre maximal de résultats à lire ; défaut 20.'),
}).strict();
