import assert from 'node:assert/strict';
import test from 'node:test';
import { publishShiftEvidence } from '../src/integrations/github/shiftEvidence.ts';
import { reportEmbed } from '../src/integrations/discord/reportEmbed.ts';

test('publishes validated zero-finding evidence and links it from Discord', async () => {
  const shift = 'night-2026-12-24';
  const report = {
    kind: 'REPORT', source: 'sonarqube-cloud-main', revision: 'a'.repeat(12),
    gate: 'OK', issues: 2, hotspots: 0, awaitingReview: 0,
    severity: { BLOCKER: 0, CRITICAL: 0, MAJOR: 0, MINOR: 0, INFO: 0 },
    priority: { P1: 0, P2: 0, P3: 0 }, recommendation: null,
  };
  const contents = JSON.stringify({
    event: 'collection_completed', time: '2026-12-24T00:00:00.000Z',
    slot: 0, shift, report, privateContext: 'do not publish',
  });
  let snapshot;
  const url = await publishShiftEvidence(shift, contents, async (args, body) => {
    assert.equal(args[2], 'PUT');
    assert.match(args[3], /runs\/evidence\/night-2026-12-24\.md$/);
    const request = JSON.parse(body);
    assert.equal(request.branch, 'main');
    snapshot = Buffer.from(request.content, 'base64').toString();
  });
  assert.match(snapshot, /Skipped: no vulnerabilities/);
  assert.doesNotMatch(snapshot, /do not publish/);
  assert.ok(reportEmbed({ ...report, evidenceUrl: url }).fields.some(field => field.value.includes(url)));
});
