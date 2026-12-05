import { z } from 'zod';

export const analyticsInput = z.object({ days: z.union([z.literal(7), z.literal(30)]), linkId: z.string().uuid().nullable() });
export const analyticsSchema = z.object({
  qr: z.number(), direct: z.number(),
  daily: z.array(z.object({ day: z.string(), qr: z.number(), direct: z.number() })),
  devices: z.array(z.object({ device: z.enum(['mobile', 'desktop', 'tablet', 'unknown']), count: z.number() })),
  ranking: z.array(z.object({ link_id: z.string(), count: z.number() })),
  recent: z.array(z.object({ link_id: z.string(), source: z.enum(['qr', 'direct']), device: z.string(), created_at: z.string() })),
});
export type Analytics = z.infer<typeof analyticsSchema>;
export function dailySeries(data: Analytics['daily'], days: 7 | 30, now = new Date()) {
  const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Array.from({ length: days }, (_, index) => {
    const date = new Date(start - (days - 1 - index) * 86400000);
    const day = date.toISOString().slice(0, 10);
    const row = data.find((item) => item.day === day);
    return { day, label: date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' }), qr: row?.qr ?? 0, direct: row?.direct ?? 0 };
  });
}