import { run, type Candidate } from './candidate.ts';
import { CandidateError } from './fixes.ts';

const repository = 'Kavin-prakash/nightwatch-security-agent';
const origin = `https://github.com/${repository}`;

export async function publishDraft(candidate: Candidate, execute = run) {
  const { dir, files, revision, body } = candidate;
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
  const title = 'Harden LegacyOps API security controls';
  await git('commit', '-m', title);
  if (await git('rev-parse', 'HEAD^{tree}') !== candidate.tree) throw new CandidateError('Commit differs from verified candidate.');
  await git('push', 'origin', `HEAD:refs/heads/${branch}`);
  let url: string;
  try {
    url = await execute(dir, 'gh', ['pr', 'create', '--draft', '--repo', repository,
      '--base', 'main', '--head', branch, '--title', title, '--body', body]);
  } catch {
    throw new CandidateError(`Pushed ${branch}, but draft creation was not confirmed. Check GitHub before retrying.`);
  }
  const number = url.startsWith(`${origin}/pull/`) ? url.slice(`${origin}/pull/`.length) : '';
  if (!/^[1-9]\d{0,8}$/.test(number)) throw new CandidateError('Draft URL not confirmed. Check GitHub before retrying.');
  return Number(number);
}
