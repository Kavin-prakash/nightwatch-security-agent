import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, writeFile, lstat, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { api, CandidateError, patchSource, planFixes } from './fixes.ts';
import type { SecurityFinding } from '../contracts.ts';

const exec = promisify(execFile);
export async function run(cwd: string, command: string, args: string[]) {
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GH_PROMPT_DISABLED: '1' } as NodeJS.ProcessEnv;
  for (const key of Object.keys(env)) {
    if (/^(SONAR_|OPENAI_|DISCORD_|OMEGA_|GITHUB_TOKEN$|GH_TOKEN$)/i.test(key)) delete env[key];
  }
  try {
    const result = await exec(command, args, { cwd, env, timeout: 120_000, maxBuffer: 4_000_000 });
    return result.stdout.trim();
  } catch {
    throw new CandidateError(`${command} ${args[0]} failed. Check the local installation, permissions and candidate directory.`);
  }
}

export async function verifyCopy(dir: string, plan: ReturnType<typeof planFixes>, beforeBuild?: (files: string[]) => Promise<void>) {
  const files = [...new Set(plan.map(f => f.file))];
  const checks = await mkdtemp(join(tmpdir(), 'nightwatch-checks-'));
  try {
    for (const file of files) {
      const path = join(dir, file);
      if (!(await lstat(path)).isFile()) throw new CandidateError('Unexpected candidate file type.');
      const source = await readFile(path, 'utf8');
      await writeFile(path, patchSource(file, source, plan));
    }
    await beforeBuild?.(files);
    // Build the isolated API and run controller checks without starting a web server.
    const project = join(dir, api, 'LegacyOps.Api.csproj');
    await writeFile(join(checks, 'Checks.csproj'), `<Project Sdk="Microsoft.NET.Sdk">
      <PropertyGroup><TargetFramework>net9.0</TargetFramework><OutputType>Exe</OutputType></PropertyGroup>
      <ItemGroup><ProjectReference Include="${project.replaceAll('&', '&amp;')}" /></ItemGroup>
    </Project>`);
    const selected = new Set(plan.map(f => f.rule));
    const verify = await readFile(new URL('../../checks/Program.cs', import.meta.url), 'utf8');
    await writeFile(join(checks, 'Program.cs'), verify);
    await run(checks, 'dotnet', ['run', '--project', 'Checks.csproj', '--', ...selected]);
    return files;
  } finally {
    await rm(checks, { recursive: true, force: true });
  }
}

export async function checkRevision(root: string, revision: string) {
  if (!/^[a-f0-9]{40}$/.test(revision) || await run(root, 'git', ['rev-parse', 'HEAD']) !== revision) {
    throw new CandidateError('Sonar revision differs from local HEAD. Sync main and wait for its analysis before applying fixes.');
  }
}

export async function prepareCandidate(root: string, revision: string, findings: SecurityFinding[]) {
  const plan = planFixes(findings);
  if (!plan.length) throw new CandidateError('No reviewed fixes match this report. No draft created.');
  await checkRevision(root, revision);
  const parent = await mkdtemp(join(tmpdir(), 'nightwatch-'));
  const dir = join(parent, 'candidate');
  await run(root, 'git', ['worktree', 'add', '--detach', dir, revision]);
  console.log('Isolated worktree:', dir);
  let tree = '';
  const files = await verifyCopy(dir, plan, async paths => {
    await run(dir, 'git', ['diff', '--check', '--', ...paths]);
    await run(dir, 'git', ['add', '--', ...paths]);
    tree = await run(dir, 'git', ['write-tree']);
  });
  await run(dir, 'git', ['diff', '--exit-code']);
  const changed = (await run(dir, 'git', ['diff', '--name-only', 'HEAD'])).split(/\r?\n/);
  if (changed.length !== files.length || changed.some(path => !files.includes(path))) {
    throw new CandidateError('Unexpected candidate diff. Publication blocked.');
  }
  const body = `Proposes ${plan.length} targeted edits for ${findings.length} baseline vulnerabilities at ${revision}.\n` +
    `Rules: ${[...new Set(plan.map(f => f.rule))].join(', ')}.\n` +
    'Local .NET build and targeted checks passed. No candidate Sonar analysis performed. ' +
    'Human review required, including changes to digest output, token format and browser access where applicable.';
  await writeFile(join(parent, 'draft.md'), body);
  return { dir, revision, files, count: plan.length, body, tree };
}

export type Candidate = Awaited<ReturnType<typeof prepareCandidate>>;
