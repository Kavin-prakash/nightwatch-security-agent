import { z } from 'zod';

const count = z.int().nonnegative();
const text = z.string().trim().min(1);

export const SecurityFinding = z.strictObject({
  id: text,
  rule: text,
  severity: z.enum(['INFO', 'MINOR', 'MAJOR', 'CRITICAL', 'BLOCKER']),
  file: text,
  line: z.int().positive().optional(),
  message: text,
});
export type SecurityFinding = z.infer<typeof SecurityFinding>;

export const RemediationTask = z.strictObject({
  id: z.uuid(),
  findingId: text,
  attempts: count,
  status: z.enum(['pending', 'in_progress', 'verified', 'failed']),
});
export type RemediationTask = z.infer<typeof RemediationTask>;

export const VerificationResult = z.strictObject({
  taskId: z.uuid(),
  buildPassed: z.boolean(),
  testsPassed: z.boolean(),
  findingResolved: z.boolean(),
});
export type VerificationResult = z.infer<typeof VerificationResult>;

// Persist only a cursor into a stable task list, never raw findings or tool output.
export const RunCheckpoint = z.strictObject({
  version: z.literal(1),
  runId: z.uuid(),
  updatedAt: z.iso.datetime(),
  phase: z.enum(['scan', 'remediate', 'verify', 'report', 'complete']),
  taskIndex: count,
  fixAttempts: count,
  sonarRetries: count,
});
export type RunCheckpoint = z.infer<typeof RunCheckpoint>;

export const NightRunReport = z.strictObject({
  runId: z.uuid(),
  startedAt: z.iso.datetime(),
  finishedAt: z.iso.datetime(),
  findings: z.array(SecurityFinding),
  tasks: z.array(RemediationTask),
  verification: z.array(VerificationResult),
});
export type NightRunReport = z.infer<typeof NightRunReport>;
