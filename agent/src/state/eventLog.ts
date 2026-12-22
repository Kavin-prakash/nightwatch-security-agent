import { appendFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { z } from 'zod';
import { RunCheckpoint } from '../contracts.ts';

const RunEvent = RunCheckpoint.pick({ runId: true, phase: true }).extend({
  kind: z.enum(['started', 'succeeded', 'failed']),
});
export type RunEvent = z.infer<typeof RunEvent>;

export async function appendEvent(path: string, event: RunEvent): Promise<void> {
  const result = RunEvent.safeParse(event);
  if (!result.success) throw new Error('Invalid run event');
  const line = JSON.stringify({ ...result.data, at: new Date().toISOString() });
  await mkdir(dirname(path), { recursive: true });
  await appendFile(path, `${line}\n`, { mode: 0o600 });
}
