import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { z } from 'zod';
import { dashboard } from '../discord/discordSchemas.ts';

const repo = 'Kavin-prakash/nightwatch-security-agent';
const base = `https://github.com/${repo}/blob/main/`;
export const shiftKey = /^(?:test|night)-\d{4}-\d{2}-\d{2}$/;
const completed = z.object({
  shift: z.string(), event: z.literal('collection_completed'), time: z.iso.datetime(),
  slot: z.int().min(0).max(13), report: dashboard,
});

function github(args: string[], input?: string) {
  const env: NodeJS.ProcessEnv = { ...process.env, GH_PROMPT_DISABLED: '1' };
  for (const key of Object.keys(env)) {
    if (/^(GH_TOKEN|GITHUB_TOKEN)$/i.test(key)) delete env[key];
  }
  const executable = process.platform === 'win32'
    ? join(process.env.ProgramFiles ?? 'C:\\Program Files', 'GitHub CLI', 'gh.exe') : 'gh';
  return new Promise<string>((resolve, reject) => {
    const child = execFile(executable, args, { env, timeout: 15_000, windowsHide: true }, (error, stdout) => {
      if (error) reject(new Error('GitHub evidence request failed.'));
      else resolve(stdout.trim());
    });
    child.stdin?.on('error', () => {});
    child.stdin?.end(input);
  });
}

export async function publishShiftEvidence(key: string, contents: string, execute = github) {
  if (!shiftKey.test(key)) throw new Error('Invalid shift key.');
  const rows = new Map<number, z.infer<typeof completed>>();
  for (const line of contents.split('\n')) {
    try {
      const parsed = completed.safeParse(JSON.parse(line));
      if (parsed.success && parsed.data.shift === key && parsed.data.report.source === 'sonarqube-cloud-main') {
        rows.set(parsed.data.slot, parsed.data);
      }
    } catch {
      // Incomplete or unrecognized log entries are not public evidence.
    }
  }
  const ordered = [...rows.values()].sort((a, b) => a.slot - b.slot);
  if (!ordered.length || ordered.at(-1)?.report.recommendation !== null) {
    throw new Error('No successful zero-finding handover to publish.');
  }
  const text = [
    `# NightWatch evidence · ${key}`, '',
    'Source: SonarQube Cloud on main. No fix pull request was created.', '',
    '| Slot | Completed (UTC) | Revision | Gate | Open issues | Vulnerabilities | Triage |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...ordered.map(({ slot, time, report }) =>
      `| ${slot + 1} | ${time} | ${report.revision ?? 'Unavailable'} | ${report.gate} | ${report.issues} | ${report.priority.P1 + report.priority.P2 + report.priority.P3} | ${report.recommendation ? 'Completed' : 'Skipped: no vulnerabilities'} |`),
    '', 'This snapshot was recorded before Discord delivery. Delivery confirmation stays in the local run log.', '',
  ].join('\n');
  const path = `runs/evidence/${key}.md`;
  const api = `repos/${repo}/contents/${path}`;
  const content = Buffer.from(text, 'utf8').toString('base64');
  try {
    await execute(['api', '--method', 'PUT', api, '--input', '-'], JSON.stringify({
      branch: 'main', message: `docs: record NightWatch evidence for ${key}`, content,
    }));
  } catch {
    // Reconcile an uncertain write without replacing an existing artifact.
    const existing = await execute(['api', `${api}?ref=main`, '--jq', '.content']);
    if (existing.replace(/\s/g, '') !== content) throw new Error('GitHub evidence was not confirmed.');
  }
  return base + path;
}
