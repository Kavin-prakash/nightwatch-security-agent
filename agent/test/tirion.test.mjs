import test from 'node:test';
import assert from 'node:assert/strict';
import { triage } from '../src/agents/team.ts';
import { args, cliEnvironment, tirionProvider, TirionError } from '../src/agents/tirion.ts';

const findings = [{ id: 'private', rule: 'S123', severity: 'MAJOR', file: 'private', message: 'private' }];

test('CLI selects the chatgpt profile, disables tools and leaves API secrets behind', () => {
  assert.equal(args[args.indexOf('--build-provider-profile') + 1], 'chatgpt');
  assert.equal(args[args.indexOf('--deny-tool') + 1], '*');
  assert.ok(args.includes('--ephemeral'));
  assert.deepEqual(args.slice(-2), ['--prompt', '-']);
  assert.deepEqual(cliEnvironment({ Path: 'bin', USERPROFILE: 'home', SONAR_TOKEN: 'private',
    OPENAI_API_KEY: 'private', DISCORD_WEBHOOK_URL: 'private', GITHUB_TOKEN: 'private' }),
    { Path: 'bin', USERPROFILE: 'home' });
});

test('Omega passes role instructions and limited data to Tirion and validates replies', async () => {
  const prompts = [];
  const replies = [[{ ref: 1, category: 'data' }], [{ ref: 1, priority: 'P1' }], { focus: 'data', action: 'manual-review' }];
  const commands = [];
  const provider = tirionProvider(AbortSignal.timeout(5000), async (input, signal, flags) => {
    prompts.push(input);
    commands.push(flags);
    const reply = replies.shift();
    return JSON.stringify(prompts.length === 3 ? { structured_output: reply, diagnostics: 'private' } : reply);
  });
  const result = await triage(findings, provider.id, provider);
  assert.equal(result.tasks[0].priority, 'P1');
  assert.equal(prompts.length, 3);
  assert.match(prompts[0], /Classify each Sonar rule/);
  assert.match(prompts[0], /S123/);
  assert.match(prompts[1], /Prioritize human review/);
  assert.match(prompts[2], /highest-priority category/);
  assert.doesNotMatch(prompts[2], /Preserve every ref/);
  assert.ok(commands.slice(0, 2).every(flags => !flags.includes('--output-schema')));
  const flags = commands[2];
  assert.equal(flags[flags.indexOf('--format') + 1], 'result-json');
  const schema = JSON.parse(flags[flags.indexOf('--output-schema') + 1]);
  assert.deepEqual(schema.properties.focus.enum, ['data']);
  assert.deepEqual(schema.required, ['focus', 'action']);
  assert.equal(schema.additionalProperties, false);
  assert.deepEqual(result.recommendation, { focus: 'data', action: 'manual-review' });
  assert.doesNotMatch(prompts.join(''), /private/);
});

test('Reporter rejects missing, failed or malformed structured output without exposing CLI details', async () => {
  for (const raw of ['private', '{}', '{"structured_output_error":"private"}',
    '{"structured_output":{"focus":"data","action":"private"}}']) {
    const replies = ['[{"ref":1,"category":"data"}]', '[{"ref":1,"priority":"P1"}]', raw];
    const provider = tirionProvider(AbortSignal.timeout(5000), async () => replies.shift());
    await assert.rejects(triage(findings, provider.id, provider), error =>
      error.message.startsWith('Reporter failed.') && !error.message.includes('private'));
  }
});

test('Tirion failures do not fall back to an API key', async () => {
  const provider = tirionProvider(AbortSignal.timeout(5000), async () => { throw new TirionError('Check sign-in'); });
  await assert.rejects(triage(findings, provider.id, provider), /Analyst failed. Check sign-in/);
});
