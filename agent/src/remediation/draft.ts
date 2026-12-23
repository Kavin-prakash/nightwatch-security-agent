import { run, type Candidate } from './candidate.ts';
import { CandidateError } from './fixes.ts';
import { lstat, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FixEvidenceSnapshot } from '../state/fixEvidence.ts';

const repository = 'Kavin-prakash/nightwatch-security-agent';
const origin = `https://github.com/${repository}`;

async function saveEvidence(dir: string, evidence: FixEvidenceSnapshot) {
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(evidence.runId) || !evidence.jsonl) {
    throw new CandidateError('Missing or invalid fix run evidence.');
  }
  let folder = dir;
  for (const part of ['runs', 'pr-evidence']) {
    folder = join(folder, part);
    try {
      await mkdir(folder);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
    if (!(await lstat(folder)).isDirectory()) throw new CandidateError('Unexpected PR evidence directory type.');
  }
  const filename = `fix-${evidence.runId}.jsonl`;
  await writeFile(join(folder, filename), evidence.jsonl, { flag: 'wx', mode: 0o600 });
  return `runs/pr-evidence/${filename}`;
}

export async function publishDraft(candidate: Candidate, evidence: FixEvidenceSnapshot, execute = run) {
  const { dir, files, revision } = candidate;
  const git = (...args: string[]) => execute(dir, 'git', args);
  const remote = await git('remote', 'get-url', '--push', 'origin');
  if (remote !== origin && remote !== `${origin}.git`) throw new CandidateError('Unexpected GitHub push destination.');
  const branch = `nightwatch/fixes-${revision.slice(0, 12)}`;
  await execute(dir, 'gh', ['auth', 'status', '--hostname', 'github.com']);
  const main = await git('ls-remote', 'origin', 'refs/heads/main');
  if (main.split(/\s/)[0] !== revision || await git('rev-parse', 'HEAD') !== revision) {
    throw new CandidateError('Remote main or candidate changed. Refresh the analysis.');
  }
  if (await git('ls-remote', 'origin', `refs/heads/${branch}`)) {
    throw new CandidateError(`Branch ${branch} already exists. Inspect it instead of publishing twice.`);
  }
  await git('switch', '--no-track', '-c', branch);
  await git('add', '--', ...files);
  if (await git('write-tree') !== candidate.tree) throw new CandidateError('Candidate changed after verification.');
  const path = await saveEvidence(dir, evidence);
  await git('add', '--', path);
  if (await git('diff', '--cached', '--name-status', candidate.tree) !== `A\t${path}`) {
    throw new CandidateError('The staged candidate differs by more than the new evidence file.');
  }
  const expectedTree = await git('write-tree');
  const title = 'Harden LegacyOps API security controls';
  await git('commit', '-m', title);
  if (await git('rev-parse', 'HEAD^{tree}') !== expectedTree) throw new CandidateError('Commit differs from verified candidate and evidence.');
  const commit = await git('rev-parse', 'HEAD');
  if (!/^[a-f0-9]{40}$/.test(commit)) throw new CandidateError('Could not identify the verified commit.');
  const link = `${origin}/blob/${commit}/${path}`;
  const body = `${candidate.body}\n\n[Open the committed run log](${link})\n\n${evidence.markdown}`;
  const scratch = await mkdtemp(join(tmpdir(), 'nightwatch-pr-'));
  let url: string;
  try {
    const bodyFile = join(scratch, 'draft.md');
    await writeFile(bodyFile, body, { encoding: 'utf8', mode: 0o600 });
    await git('push', 'origin', `HEAD:refs/heads/${branch}`);
    try {
      url = await execute(dir, 'gh', ['pr', 'create', '--draft', '--repo', repository,
        '--base', 'main', '--head', branch, '--title', title, '--body-file', bodyFile]);
    } catch {
      throw new CandidateError(`Pushed ${branch}, but draft creation was not confirmed. Check GitHub before retrying.`);
    }
  } finally {
    await rm(scratch, { recursive: true, force: true }).catch(() => {});
  }
  const number = url.startsWith(`${origin}/pull/`) ? url.slice(`${origin}/pull/`.length) : '';
  if (!/^[1-9]\d{0,8}$/.test(number)) throw new CandidateError('Draft URL not confirmed. Check GitHub before retrying.');
  return Number(number);
}
