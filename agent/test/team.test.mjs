import assert from 'node:assert/strict';
import test from 'node:test';
import { configuredModel, triage } from '../src/agents/team.ts';

const finding = { id: 'private-id', rule: 'csharpsquid:S123', severity: 'MAJOR', file: 'private.cs', message: 'private-message' };
const findings = [finding, { ...finding, id: 'second', rule: 'private-rule', severity: 'BLOCKER' }];
const labels = [{ ref: 2, category: 'access' }, { ref: 1, category: 'other' }];
const priorities = [{ ref: 1, priority: 'P2' }, { ref: 2, priority: 'P1' }];
const recommendation = { focus: 'access', action: 'review-controls' };

function fixture(...responses) {
  const requests = [];
  const provider = {
    id: 'fixture', supports: ['text'],
    async generate(request) {
      requests.push(JSON.stringify(request.messages));
      // Omega may retry transient failures; keep returning the same provider error.
      const response = responses[0] instanceof Error ? responses[0] : responses.shift();
      if (response instanceof Error) throw response;
      return { content: [{ type: 'text', text: typeof response === 'string' ? response : JSON.stringify(response) }] };
    },
  };
  return { requests, run: (items = findings) => triage(items, provider.id, provider) };
}

test('model choice must be explicit and never reflected in errors', () => {
  assert.equal(configuredModel('vendor:example'), 'vendor:example');
  for (const input of [undefined, '', 'private', 'https://user@host']) {
    assert.throws(() => configuredModel(input), /Set OMEGA_MODEL/);
  }
});

test('Omega coordinates validated stages by reference without forwarding private fields', async () => {
  const { requests, run } = fixture(labels, priorities, recommendation);
  const result = await run();
  assert.equal(requests.length, 3);
  assert.doesNotMatch(requests.join(''), /private/);
  assert.match(requests[0], /csharpsquid:S123/);
  assert.match(requests[1], /access/);
  assert.match(requests[2], /P1/);
  assert.deepEqual(result.tasks.map(t => [t.ref, t.category, t.priority]), [[2, 'access', 'P1'], [1, 'other', 'P2']]);
  assert.deepEqual(result.recommendation, recommendation);
});

test('no findings skip inference; oversized reports fail rather than truncate', async () => {
  const { requests, run } = fixture();
  assert.deepEqual(await run([]), { tasks: [], recommendation: null });
  await assert.rejects(run(Array(101).fill(finding)), /100 findings/);
  assert.equal(requests.length, 0);
});

test('rejects missing, duplicate or invented finding references', async () => {
  for (const invalid of [[labels[0]], [labels[0], labels[0]], [labels[1], { ...labels[0], ref: 3 }]]) {
    const { requests, run } = fixture(invalid);
    await assert.rejects(run(), /references/);
    assert.equal(requests.length, 1);
  }
});

test('rejects unsupported output, inconsistent summaries and private provider errors', async () => {
  await assert.rejects(fixture(labels, priorities, { ...recommendation, focus: 'other' }).run(), /highest priority/);
  await assert.rejects(fixture(labels, [{ ...priorities[0], text: 'private' }]).run(), /Triage failed/);
  await assert.rejects(fixture(new Error('private')).run(), { message: 'Analyst failed. Omega could not run the model. Check vendor:model and provider credentials.' });
});

test('provider failures identify model access, authentication, quota and timeout without raw text', async () => {
  for (const [fields, reason] of [
    [{ status: 404 }, /404.*OMEGA_MODEL/], [{ status: 401 }, /401.*key/],
    [{ status: 403 }, /403.*permissions/], [{ status: 429 }, /rate limits/],
    [{ status: 429, errorType: 'insufficient_quota' }, /billing/],
    [{ name: 'TimeoutError' }, /timed out/], [{ status: 503 }, /503/],
  ]) {
    const problem = Object.assign(new Error('private'), fields);
    await assert.rejects(fixture(problem).run(), error => reason.test(error.message) && !error.message.includes('private'));
  }
});

test('accepts a single fenced JSON response but rejects prose and schema violations', async () => {
  const block = '```json\n' + JSON.stringify(labels) + '\n```';
  assert.deepEqual((await fixture(block, priorities, recommendation).run()).recommendation, recommendation);
  await assert.rejects(fixture('private ' + block).run(), { message: 'Analyst failed. Model returned invalid JSON.' });
  await assert.rejects(fixture({ private: true }).run(), /response schema/);
});
