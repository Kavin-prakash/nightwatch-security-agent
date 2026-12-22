import assert from 'node:assert/strict';
import test from 'node:test';
import { directOpenAI } from '../src/agents/openai.ts';
import { triage } from '../src/agents/team.ts';

const env = { OPENAI_MODEL: 'test-model', OPENAI_API_KEY: 'test-only' };
const findings = [{ id: 'private', message: 'private', file: 'private', rule: 'S123', severity: 'MAJOR' }];

test('direct mode needs a bare model ID and a key, not Omega settings', () => {
  for (const model of [undefined, 'openai:example', 'https://example.org']) {
    assert.throws(() => directOpenAI({ ...env, OPENAI_MODEL: model }), /OPENAI_MODEL/);
  }
  assert.throws(() => directOpenAI({ OPENAI_MODEL: 'example' }), /OPENAI_API_KEY/);
});

test('direct Responses API coordinates three validated roles without sending raw findings', async () => {
  const replies = [[{ ref: 1, category: 'data' }], [{ ref: 1, priority: 'P2' }], { focus: 'data', action: 'manual-review' }];
  const calls = [];
  const model = directOpenAI(env, async (url, options) => {
    calls.push({ url, options });
    return Response.json({ status: 'completed', output: [{ type: 'reasoning' }, {
      type: 'message', content: [{ type: 'output_text', text: JSON.stringify(replies.shift()) }],
    }] });
  });
  const report = await triage(findings, model);
  assert.equal(report.tasks[0].priority, 'P2');
  assert.equal(calls.length, 3);
  for (const { url, options } of calls) {
    assert.equal(url, 'https://api.openai.com/v1/responses');
    assert.equal(options.headers.Authorization, 'Bearer test-only');
    assert.equal(options.redirect, 'error');
    const body = JSON.parse(options.body);
    assert.equal(body.model, env.OPENAI_MODEL);
    assert.equal(body.stream, false);
    assert.equal(body.store, false);
    assert.doesNotMatch(options.body, /private|test-only/);
  }
});

test('direct errors are safe and do not retry or fall back', async () => {
  for (const [response, reason] of [
    [new Response('private', { status: 404 }), /404.*OPENAI_MODEL/],
    [Response.json({ error: { code: 'insufficient_quota' } }, { status: 429 }), /billing/],
    [Response.json({ error: { type: 'insufficient_quota', message: 'private' } }, { status: 429 }), /quota exhausted/],
    [Response.json({ error: { code: 'billing_hard_limit_reached' } }, { status: 429 }), /billing/],
    [Response.json({ error: { code: 'rate_limit_exceeded' } }, {
      status: 429, headers: { 'Retry-After': '32' },
    }), /rate limit reached.*32 seconds/],
    [Response.json({ error: { type: 'rate_limit_exceeded' } }, { status: 429 }), /request and token limits/],
    [new Response('private', { status: 429, headers: { 'Retry-After': 'private' } }), /Cause unspecified/],
    [Response.json({ status: 'incomplete', output: [] }), /incomplete/],
    [Response.json({ status: 'completed', output: [{ type: 'message', content: [{ type: 'refusal' }] }] }), /refused/],
  ]) {
    let calls = 0;
    const model = directOpenAI(env, async () => { calls++; return response; });
    await assert.rejects(triage(findings, model), error => reason.test(error.message) && !error.message.includes('private'));
    assert.equal(calls, 1);
  }
});
