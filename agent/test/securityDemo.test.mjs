import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { planFixes } from '../src/remediation/fixes.ts';

test('offline demo returns 32 distinct simulated findings outside the live repair catalog', () => {
  const output = execFileSync(process.execPath, ['src/securityDemo.ts'], { encoding: 'utf8' });
  const report = JSON.parse(output);
  assert.equal(report.mode, 'offline-simulation');
  assert.equal(report.total, 32);
  assert.equal(report.tasks.length, 32);
  assert.equal(new Set(report.tasks.map(t => t.id)).size, 32);
  assert.equal(new Set(report.tasks.map(t => t.message)).size, 32);
  assert.ok(report.tasks.every(t => t.id.startsWith('DEMO-') && t.file.startsWith('simulation/')));
  assert.deepEqual(report.priority, { P1: 8, P2: 16, P3: 8 });
  assert.deepEqual(planFixes(report.tasks), []);
});
