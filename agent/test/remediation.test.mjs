import assert from 'node:assert/strict';
import test from 'node:test';
import { cp, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { api, fixes, patchSource, planFixes } from '../src/remediation/fixes.ts';
import { prepareCandidate, verifyCopy } from '../src/remediation/candidate.ts';
import { publishDraft } from '../src/remediation/draft.ts';
import { options } from '../src/remediation/options.ts';
import { sendNotification } from '../src/integrations/discord/discordClient.ts';

const findings = fixes.map(({ rule, file, line }) => ({ rule: `csharpsquid:${rule}`, file, line }));

test('side effects are independent opt-ins and dry run cannot send or publish', () => {
  assert.deepEqual(options(['--tirion']), { mode: '--tirion', fix: false, notify: false, draft: false });
  assert.deepEqual(options(['--fix', '--tirion', '--draft', '--notify']), { mode: '--tirion', fix: true, notify: true, draft: true });
  for (const args of [['--dry-run', '--notify'], ['--draft'], ['--fix', '--fix'], ['--oops'], ['--openai', '--tirion']]) {
    assert.throws(() => options(args));
  }
});

test('unknown locations, stale inputs and changed source cannot generate unrelated edits', async () => {
  assert.deepEqual(planFixes([{ ...findings[0], file: '../other' }, { ...findings[0], line: 3 }]), []);
  assert.throws(() => patchSource(fixes[0].file, 'different', fixes), /no longer matches/);
  await assert.rejects(prepareCandidate('.', '', findings), /revision differs/);
  await assert.rejects(prepareCandidate('.', 'a'.repeat(40), []), /No reviewed/);
});

test('apply the seven known fixes to a temp copy, compile and run .NET checks', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'nightwatch-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = new URL(`../../${api}/`, import.meta.url);
  await cp(source, join(dir, api), { recursive: true, filter: p => !/[\\/](bin|obj)$/.test(p) });
  const files = await verifyCopy(dir, planFixes(findings));
  assert.equal(files.length, 3);
  const text = (await Promise.all(files.map(file => readFile(join(dir, file), 'utf8')))).join('\n');
  assert.doesNotMatch(text, /AllowAnyOrigin|ServerCertificateCustomValidationCallback|new Random\(|MD5.HashData|SHA1.HashData|new XmlUrlResolver/);
  assert.match(text, /TimeSpan.FromMilliseconds\(250\)/);
  assert.equal(text.match(/SHA256.HashData/g).length, 2);
});

const revision = 'a'.repeat(40);
const root = 'https://github.com/Kavin-prakash/nightwatch-security-agent';
const candidate = { dir: 'isolated', revision, files: [fixes[0].file], tree: 'verified', body: 'Review' };
function mock(changes = {}) {
  const calls = [];
  const execute = async (cwd, command, args) => {
    assert.equal(cwd, candidate.dir);
    calls.push([command, ...args]);
    const key = args.join(' ');
    return changes[key] ?? ({
      'remote get-url --push origin': root + '.git', 'ls-remote origin refs/heads/main': revision,
      'rev-parse HEAD': revision, 'write-tree': 'verified', 'rev-parse HEAD^{tree}': 'verified',
    })[key] ?? (args[0] === 'pr' ? `${root}/pull/42` : '');
  };
  return { execute, calls };
}

test('draft pushes only a dedicated branch and sends only an aggregate with confirmed PR link', async () => {
  const { execute, calls } = mock();
  const draft = await publishDraft(candidate, execute);
  assert.equal(draft, 42);
  assert.deepEqual(calls.find(c => c[1] === 'push'), ['git', 'push', 'origin', 'HEAD:refs/heads/nightwatch/fixes-aaaaaaaaaaaa']);
  assert.deepEqual(calls.at(-1).slice(0, 4), ['gh', 'pr', 'create', '--draft']);
  let sent;
  await sendNotification('https://discord.com/api/webhooks/123/test-only', { kind: 'CANDIDATE', edits: 7, baseline: 7, draft }, async (_, options) => {
    sent = JSON.parse(options.body).content;
    return Response.json({ id: '1' });
  });
  assert.ok(sent.includes(`${root}/pull/42`));
  assert.match(sent, /rescan pending/);
});

test('stale main, wrong remote, duplicate branch and changed trees block push', async () => {
  for (const changes of [{ 'ls-remote origin refs/heads/main': 'stale' }, { 'remote get-url --push origin': 'other' },
    { 'ls-remote origin refs/heads/nightwatch/fixes-aaaaaaaaaaaa': 'exists' }, { 'write-tree': 'other' }, { 'rev-parse HEAD^{tree}': 'other' }]) {
    const { execute, calls } = mock(changes);
    await assert.rejects(publishDraft(candidate, execute));
    assert.ok(!calls.some(c => c[1] === 'push' || c[1] === 'pr'));
  }
});
