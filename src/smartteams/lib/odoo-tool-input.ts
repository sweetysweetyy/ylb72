import { z } from 'zod';

const id = () => z.number().int().positive();
const text = () => z.string().trim().min(1).max(50000);
const day = () => z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v => {
  const d = new Date(`${v}T00:00:00Z`); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
});
const moment = () => z.string().regex(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/).refine(v => {
  const d = new Date(`${v.replace(' ', 'T')}Z`); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 19).replace('T', ' ') === v;
});
const line = (purchase: boolean) => z.array(z.tuple([z.literal(0), z.literal(0), z.object({
  product_id: id().describe('Identifiant du produit Odoo accessible.'),
  [purchase ? 'product_qty' : 'product_uom_qty']: z.number().positive().describe('Quantité à commander.'),
  price_unit: z.number().describe('Prix unitaire dans la devise de la commande.'),
}).strict()])).min(1).max(200);
const fields: Record<string, z.ZodType> = {
  name: text(), subject: text(), description: text(), note: text(), notes: text(), body: text(), body_html: text(),
  location: text(), job_title: text(), work_phone: text(), phone: text(), default_code: text(), description_sale: text(),
  expected_revenue: z.number(), probability: z.number().min(0).max(100), list_price: z.number(), standard_price: z.number(),
  email_from: z.string().trim().email(), work_email: z.string().trim().email(),
  date_order: z.union([day(), moment()]), validity_date: day(), invoice_date: day(), invoice_date_due: day(), date_deadline: day(), start: moment(), stop: moment(),
  move_type: z.enum(['out_invoice', 'in_invoice']),
  invoice_line_ids: z.array(z.tuple([z.literal(0), z.literal(0), z.object({
    name: text().describe('Libellé de la ligne de facture.'), quantity: z.number().describe('Quantité facturée.'), price_unit: z.number().describe('Prix unitaire facturé.'),
  }).strict()])).min(1).max(200),
  partner_ids: z.array(z.tuple([z.literal(6), z.literal(0), z.array(id()).max(200)])).max(1),
  user_ids: z.array(z.tuple([z.literal(6), z.literal(0), z.array(id()).max(200)])).max(1),
};
export function odooToolInput(model: string, kind: 'create' | 'write' | 'unlink' | 'action', descriptions: Record<string, string>) {
  const shape: Record<string, z.ZodType> = {};
  if (kind !== 'create') shape['id'] = id().describe(`Identifiant de l’enregistrement ${model} accessible dans votre société Odoo.`);
  if (kind === 'create' || kind === 'write') for (const [key, description] of Object.entries(descriptions)) {
    const field = key === 'order_line' ? line(model === 'purchase.order') : key.endsWith('_id') ? id() : fields[key];
    if (!field) throw new Error(`Type Odoo non défini : ${model}.${key}`);
    // Keep legacy optional fields; Odoo itself enforces model-specific required values.
    shape[key] = field.optional().describe(`${description} ; absent : ${kind === 'create' ? 'défaut Odoo' : 'valeur existante conservée'}.`);
  }
  return z.object(shape).strict();
}
