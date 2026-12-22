import { z } from 'zod';
import { SecurityFinding } from '../../contracts.ts';

const text = z.string().min(1);
export const health = z.object({ status: text });
export const auth = z.object({ valid: z.boolean() });
export const project = z.object({ component: z.object({ key: text, qualifier: z.literal('TRK') }) });
export const analyses = z.object({ analyses: z.array(z.object({
  key: text, date: text, revision: text.optional(),
})) });
export const gate = z.object({ projectStatus: z.object({
  status: z.enum(['OK', 'WARN', 'ERROR', 'NONE']),
}) });
export const metricKeys = ['vulnerabilities', 'security_hotspots', 'security_rating'] as const;
export const metrics = z.object({ component: z.object({
  key: text,
  measures: z.array(z.object({ metric: z.enum(metricKeys), value: z.string().regex(/^\d+(\.\d+)?$/) })),
}) });
export const paging = z.object({
  pageIndex: z.int().positive(), pageSize: z.int().positive(), total: z.int().nonnegative(),
});
export const issue = SecurityFinding.omit({ id: true, file: true }).extend({
  key: text, project: text, component: text, type: text,
}).strip();
export const hotspot = z.object({
  key: text, project: text, status: z.enum(['TO_REVIEW', 'REVIEWED']),
});
