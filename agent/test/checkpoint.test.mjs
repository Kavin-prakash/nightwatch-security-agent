import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { loadCheckpoint, saveCheckpoint } from '../src/state/checkpointStore.ts';
import { appendEvent } from '../src/state/eventLog.ts';

const checkpoint = {
  version: 1, runId: randomUUID(), updatedAt: new Date().toISOString(),
  phase: 'scan', taskIndex: 0, fixAttempts: 0, sonarRetries: 0,
};

async function fixture(t) {
  const dir = await fs.mkdtemp(join(tmpdir(), 'nightwatch-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return { dir, path: join(dir, 'checkpoint.json') };
}

test('loads only the last published checkpoint, ignoring interrupted writes', async t => {
  const { path } = await fixture(t);
  assert.equal(await loadCheckpoint(path), null);
  await saveCheckpoint(path, checkpoint);
  const next = { ...checkpoint, phase: 'verify', fixAttempts: 1 };
  await saveCheckpoint(path, next);
  await fs.writeFile(`${path}.abandoned.tmp`, '{');
  assert.deepEqual(await loadCheckpoint(path), next);
});

test('rejects corrupt and incompatible state without quoting its contents', async t => {
  const { path } = await fixture(t);
  await fs.writeFile(path, 'private-truncated');
  await assert.rejects(loadCheckpoint(path), { message: 'Invalid checkpoint JSON' });
  for (const patch of [{ version: 2 }, { taskIndex: -1 }, { phase: 'private' }, { token: 'private' }]) {
    await fs.writeFile(path, JSON.stringify({ ...checkpoint, ...patch }));
    await assert.rejects(loadCheckpoint(path), { message: 'Invalid checkpoint data' });
  }
});

test('a partial write cannot truncate the live checkpoint', async t => {
  const { dir, path } = await fixture(t);
  await saveCheckpoint(path, checkpoint);
  const open = fs.open;
  t.mock.method(fs, 'open', async (...args) => {
    const file = await open(...args);
    t.mock.method(file, 'writeFile', async () => {
      await file.write('{');
      throw new Error('simulated disk full');
    });
    return file;
  });
  await assert.rejects(saveCheckpoint(path, { ...checkpoint, taskIndex: 1 }), /simulated disk full/);
  assert.deepEqual(await loadCheckpoint(path), checkpoint);
  assert.deepEqual(await fs.readdir(dir), ['checkpoint.json']);
});

test('invalid saves and failed replacement preserve the previous file', async t => {
  const { dir, path } = await fixture(t);
  await saveCheckpoint(path, checkpoint);
  const original = await fs.readFile(path, 'utf8');
  await assert.rejects(saveCheckpoint(path, { ...checkpoint, token: 'private' }), /Invalid checkpoint/);
  t.mock.method(fs, 'rename', async (temp, dest) => {
    assert.equal(dest, path);
    assert.equal((await loadCheckpoint(temp)).phase, 'verify');
    throw new Error('simulated rename failure');
  });
  await assert.rejects(saveCheckpoint(path, { ...checkpoint, phase: 'verify' }), /simulated rename failure/);
  assert.equal(await fs.readFile(path, 'utf8'), original);
  assert.deepEqual(await fs.readdir(dir), ['checkpoint.json']);
});

test('event log accepts only structured events and appends JSON lines', async t => {
  const { dir } = await fixture(t);
  const path = join(dir, 'events.jsonl');
  const event = { runId: checkpoint.runId, phase: 'scan', kind: 'started' };
  await appendEvent(path, event);
  await assert.rejects(appendEvent(path, { ...event, message: 'private' }), /Invalid run event/);
  await appendEvent(path, { ...event, kind: 'succeeded' });
  const raw = await fs.readFile(path, 'utf8');
  assert.ok(!raw.includes('private'));
  assert.deepEqual(raw.trim().split('\n').map(line => JSON.parse(line).kind), ['started', 'succeeded']);
});
