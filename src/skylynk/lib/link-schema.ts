import { z } from 'zod';

export const urlSchema = z.string().trim().max(4096).url('Entrez une URL valide.').refine((value) => {
  const url = new URL(value);
  return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password;
}, 'Utilisez une URL http ou https, sans identifiants.');
export const linkCodeSchema = z.string().regex(/^[a-z0-9][a-z0-9-]{1,46}[a-z0-9]$/, 'Utilisez 3 à 48 lettres minuscules, chiffres ou tirets, sans tiret au début ni à la fin.');
export const customCodeSchema = z.string().trim().toLowerCase().pipe(z.union([z.literal(''), linkCodeSchema]));
export const linkSchema = z.object({ url: urlSchema, title: z.string().trim().min(1).max(120), customCode: customCodeSchema.optional() });
export function shortUrl(origin: string, code: string) { return `${origin}/skylynk-r/${code}`; }
export function qrUrl(origin: string, code: string) { return `${shortUrl(origin, code)}?src=qr`; }
export function visitMetadata(requestUrl: string, userAgent: string) {
  const source = new URL(requestUrl).searchParams.get('src') === 'qr' ? 'qr' : 'direct';
  const device = !userAgent ? 'unknown' : /ipad|tablet|android(?!.*mobile)/i.test(userAgent) ? 'tablet' : /mobile|iphone|ipod/i.test(userAgent) ? 'mobile' : 'desktop';
  return { source, device };
}