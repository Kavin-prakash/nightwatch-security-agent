import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import { dirname } from 'node:path';
import { RunCheckpoint } from '../contracts.ts';

function validate(value: unknown): RunCheckpoint {
  const result = RunCheckpoint.safeParse(value);
  if (!result.success) throw new Error('Invalid checkpoint data');
  return result.data;
}

export async function loadCheckpoint(path: string): Promise<RunCheckpoint | null> {
  let raw: string;
  try {
    raw = await fs.readFile(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }

  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error('Invalid checkpoint JSON');
  }
  return validate(value);
}

export async function saveCheckpoint(path: string, checkpoint: RunCheckpoint): Promise<void> {
  const json = JSON.stringify(validate(checkpoint));
  await fs.mkdir(dirname(path), { recursive: true });
  // Same directory keeps replacement on one filesystem. Never unlink the live file.
  const temp = `${path}.${randomUUID()}.tmp`;
  const file = await fs.open(temp, 'wx', 0o600);
  try {
    try {
      await file.writeFile(json, 'utf8');
      await file.sync();
    } finally {
      await file.close();
    }
    await fs.rename(temp, path);
  } catch (error) {
    await fs.rm(temp, { force: true }).catch(() => undefined);
    throw error;
  }
}
