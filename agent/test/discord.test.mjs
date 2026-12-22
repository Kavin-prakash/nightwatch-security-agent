import assert from 'node:assert/strict';
import test from 'node:test';
import { aggregateTasks } from '../src/integrations/discord/reportEmbed.ts';
import { message } from '../src/integrations/discord/discordMessages.ts';
import { sendNotification } from '../src/integrations/discord/discordClient.ts';

const webhook = 'https://discord.com/api/webhooks/123/test-only-discord';

const report = {
  kind: 'REPORT', gate: 'OK', revision: '4717b3f9dbb7', issues: 11, hotspots: 0, awaitingReview: 0,
  ...aggregateTasks(['CRITICAL', 'CRITICAL', 'CRITICAL', 'BLOCKER', 'MAJOR', 'MAJOR', 'MINOR']
    .map((severity, i) => ({ severity, priority: i < 4 ? 'P1' : i < 6 ? 'P2' : 'P3', file: 'private.cs' }))),
  recommendation: { focus: 'data', action: 'review-data-handling' },
};

async function dashboard(event) {
  let payload;
  await sendNotification(webhook, event, async (_, options) => {
    payload = JSON.parse(options.body);
    return Response.json({ id: '123' });
  });
  assert.deepEqual(payload.allowed_mentions, { parse: [] });
  assert.equal(payload.embeds.length, 1);
  assert.equal(payload.content, undefined);
  assert.doesNotMatch(JSON.stringify(payload), /private|test-only-discord/);
  const [embed] = payload.embeds;
  assert.ok(embed.fields.length <= 25 && JSON.stringify(embed).length < 6000);
  for (const field of embed.fields) {
    assert.ok(field.name.length <= 256 && field.value.length <= 1024);
    assert.ok(message(event).includes(field.value));
  }
  return embed;
}

test('report uses an urgent dashboard even when the quality gate passed', async () => {
  const embed = await dashboard(report);
  assert.match(embed.description, /Action required.*\n.*Passed.*Read-only/);
  assert.match(embed.footer.text, /4717b3f9dbb7.*No code changed/);
  const fields = Object.fromEntries(embed.fields.map(f => [f.name, f.value]));
  assert.match(fields['Open issues'], /11/);
  assert.match(fields.Vulnerabilities, /7.*4 urgent/);
  assert.match(fields['SonarQube severity'], /Blocker .*1.*Critical .*3.*Major .*2.*Minor .*1.*Info .*0/);
  assert.match(fields['AI review queue'], /P1 .*4.*\n.*P2 .*2.*\n.*P3 .*1/);
  assert.match(fields['Next action'], /Review data handling/);
});

test('clean, pending hotspot and failed gate states have distinct status and guidance', async () => {
  const clean = { ...report, revision: null, ...aggregateTasks([]), recommendation: null };
  const ok = await dashboard(clean);
  const pending = await dashboard({ ...clean, hotspots: 3, awaitingReview: 2 });
  const failed = await dashboard({ ...clean, gate: 'ERROR' });
  assert.equal(new Set([ok.color, pending.color, failed.color]).size, 3);
  assert.match(ok.description, /No open vulnerabilities/);
  assert.match(pending.fields.at(-1).value, /hotspots/);
  assert.match(failed.description, /Failed/);
  assert.match(failed.fields.at(-1).value, /quality gate/);
});

test('dashboard distinguishes local edits from published drafts and does not claim resolutions', async () => {
  const local = await dashboard({ ...report, candidate: { edits: 3 } });
  const draft = await dashboard({ ...report, candidate: { edits: 3, draft: 42 } });
  assert.match(local.fields.at(-1).value, /Local only/);
  assert.match(draft.fields.at(-1).value, /rescan pending.*Review draft #42.*pull\/42/);
  assert.match(draft.fields[1].value, /7/);
});

test('inconsistent counts or untrusted dashboard text are rejected before delivery', async () => {
  let calls = 0;
  for (const patch of [{ issues: 1 }, { priority: { P1: 0, P2: 0, P3: 1 } }, { awaitingReview: 1 },
    { revision: webhook }, { recommendation: { focus: 'data', action: '@everyone' } }, { candidate: { edits: 8 } }]) {
    await assert.rejects(sendNotification(webhook, { ...report, ...patch }, async () => { calls++; }), /Invalid Discord notification/);
  }
  assert.equal(calls, 0);
});

test('test message requires confirmation, disables mentions and excludes configuration', async () => {
  const sent = [];
  await sendNotification(webhook, { kind: 'TEST' }, async (url, options) => {
    sent.push({ url, options });
    return Response.json({ id: '123', token: 'ignored' });
  });
  assert.equal(sent.length, 1);
  const [{ url, options }] = sent;
  assert.equal(url.searchParams.get('wait'), 'true');
  assert.equal(options.method, 'POST');
  assert.equal(options.redirect, 'manual');
  assert.deepEqual(JSON.parse(options.body), {
    content: 'NightWatch — Discord webhook test. No agents started.', allowed_mentions: { parse: [] },
  });
});

test('lifecycle notifications use fixed templates and aggregate counts only', async () => {
  const messages = [];
  for (const event of [
    { kind: 'RUN_STARTED' }, { kind: 'BASELINE_LOADED', issues: 11 },
    { kind: 'TRIAGE_COMPLETED', tasks: 2 }, { kind: 'VERIFICATION_FAILED' },
    { kind: 'RUN_RECOVERED' }, { kind: 'RUN_FAILED' },
    { kind: 'RUN_COMPLETED', vulnerabilities: 7, hotspots: 0 },
  ]) {
    await sendNotification(webhook, event, async (_, options) => {
      messages.push(JSON.parse(options.body).content);
      return Response.json({ id: '42' });
    });
  }
  assert.equal(new Set(messages).size, 7);
  assert.match(messages.at(-1), /Vulnerabilities: 7. Hotspots: 0/);
});

test('invalid targets and unexpected fields are rejected before sending', async () => {
  let calls = 0;
  const request = async () => { calls++; };
  for (const target of [undefined, 'bad', webhook.replace('https:', 'http:'),
    webhook.replace('discord.com', 'example.org'), `${webhook}?wait=false`, `${webhook}#fragment`]) {
    await assert.rejects(sendNotification(target, { kind: 'TEST' }, request), /invalid DISCORD_WEBHOOK_URL/);
  }
  for (const event of [{ kind: 'TEST', message: webhook }, { kind: 'BASELINE_LOADED', issues: -1 }]) {
    await assert.rejects(sendNotification(webhook, event, request), /Invalid Discord notification/);
  }
  assert.equal(calls, 0);
});

test('never retries or exposes response bodies, URLs or transport failures', async () => {
  for (const response of [
    () => new Response(webhook, { status: 429 }),
    () => new Response(null, { status: 302 }),
    () => Response.json({ error: webhook }),
    () => new Response(null, { status: 204 }),
    () => { throw new Error(webhook); },
  ]) {
    let calls = 0;
    await assert.rejects(sendNotification(webhook, { kind: 'TEST' }, async () => {
      calls++;
      return response();
    }), error => /^Discord (delivery not confirmed|webhook: HTTP)/.test(error.message) && !error.message.includes(webhook));
    assert.equal(calls, 1);
  }
});
