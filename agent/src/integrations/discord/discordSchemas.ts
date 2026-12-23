import { z } from 'zod';

const count = z.int().nonnegative();

export const dashboard = z.strictObject({
  kind: z.literal('REPORT'),
  source: z.literal('sonarqube-cloud-main').optional(),
  evidenceUrl: z.string().regex(/^https:\/\/github\.com\/Kavin-prakash\/nightwatch-security-agent\/blob\/main\/runs\/evidence\/(?:test|night)-\d{4}-\d{2}-\d{2}\.md$/).optional(),
  revision: z.string().regex(/^[a-f0-9]{12}$/i).nullable(),
  gate: z.enum(['OK', 'WARN', 'ERROR', 'NONE']),
  issues: count, hotspots: count, awaitingReview: count,
  severity: z.strictObject({ BLOCKER: count, CRITICAL: count, MAJOR: count, MINOR: count, INFO: count }),
  priority: z.strictObject({ P1: count, P2: count, P3: count }),
  recommendation: z.strictObject({
    focus: z.enum(['access', 'data', 'configuration', 'input', 'other']),
    action: z.enum(['review-controls', 'review-data-handling', 'review-configuration', 'manual-review']),
  }).nullable(),
  candidate: z.strictObject({ edits: z.int().positive(), draft: z.int().positive().optional() }).optional(),
}).refine(report => {
  const total = Object.values(report.severity).reduce((sum, n) => sum + n, 0);
  const { P1, P2, P3 } = report.priority;
  return total === P1 + P2 + P3 && total <= report.issues && report.awaitingReview <= report.hotspots &&
    (report.candidate?.edits ?? 0) <= total && Boolean(report.recommendation) === (total > 0);
});
export type Dashboard = z.infer<typeof dashboard>;

// Never accept arbitrary text, findings, run configuration or error messages.
export const Notification = z.discriminatedUnion('kind', [
  dashboard,
  z.strictObject({ kind: z.literal('TEST') }),
  z.strictObject({ kind: z.literal('RUN_STARTED') }),
  z.strictObject({ kind: z.literal('BASELINE_LOADED'), issues: count }),
  z.strictObject({ kind: z.literal('TRIAGE_COMPLETED'), tasks: count }),
  z.strictObject({ kind: z.literal('VERIFICATION_FAILED') }),
  z.strictObject({ kind: z.literal('RUN_RECOVERED') }),
  z.strictObject({ kind: z.literal('RUN_COMPLETED'), vulnerabilities: count, hotspots: count }),
  z.strictObject({ kind: z.literal('CANDIDATE'), baseline: count, edits: count, draft: z.int().positive().optional() }),
  z.strictObject({ kind: z.literal('RUN_FAILED') }),
]);
export type Notification = z.infer<typeof Notification>;

export const receipt = z.object({ id: z.string().regex(/^\d+$/) });
