import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { triage } from './agents/team.ts';
import { tirionProvider } from './agents/tirion.ts';
import { CLOUD_PROJECT, createCloudSonarClient } from './integrations/sonar/sonarClient.ts';
import { sendNotification } from './integrations/discord/discordClient.ts';
import { aggregateTasks } from './integrations/discord/reportEmbed.ts';
import { dashboard, type Notification } from './integrations/discord/discordSchemas.ts';
import { publishShiftEvidence } from './integrations/github/shiftEvidence.ts';

const args = process.argv.slice(2);
const [mode, action] = args;
if (args.length !== 2 || (mode !== 'test' && mode !== 'night') ||
    (action !== 'collect' && action !== 'report')) {
  console.error('Usage: scheduled (test|night) (collect|report)');
  process.exit(2);
}

const now = new Date();
const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);
const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata', hourCycle: 'h23', hour: '2-digit', minute: '2-digit',
}).format(now);
const key = `${mode}-${day}`;
const logs = fileURLToPath(new URL('../../runs/logs/', import.meta.url));
const state = fileURLToPath(new URL('../.nightshift/scheduled/', import.meta.url));
const evidence = join(logs, `${key}.jsonl`);

async function event(name: string, data: object = {}) {
  await appendFile(evidence, JSON.stringify({
    time: new Date().toISOString(), shift: key, event: name, ...data,
  }) + '\n');
}

async function claim(id: string) {
  try {
    await writeFile(join(state, `${key}-${id}`), new Date().toISOString(), { flag: 'wx' });
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') return false;
    throw error;
  }
}

async function collect() {
  const [hour, minute] = clock.split(':').map(Number) as [number, number];
  const minutes = hour * 60 + minute;
  const first = mode === 'test' ? 14 * 60 + 30 : 0;
  const end = mode === 'test' ? 15 * 60 : 7 * 60;
  const cadence = mode === 'test' ? 10 : 30;
  if (minutes < first || minutes >= end) return;
  const slot = Math.floor((minutes - first) / cadence);
  if (!await claim(`collect-${slot}`)) return;
  await event('collection_started', { slot });
  try {
    const baseline = await createCloudSonarClient().scan();
    const revision = baseline.analysis.revision ?? '';
    await event('baseline_read', {
      slot, source: 'sonarqube-cloud-main', project: CLOUD_PROJECT, gate: baseline.gate, findings: baseline.findings.length,
    });
    if (!baseline.findings.length) await event('triage_skipped_no_vulnerabilities', { slot });
    const provider = tirionProvider(AbortSignal.timeout(120_000));
    const { tasks, recommendation } = await triage(baseline.findings, provider.id, provider,
      role => event('agent_completed', { slot, role }));
    const report = dashboard.parse({
      kind: 'REPORT', source: 'sonarqube-cloud-main', gate: baseline.gate, issues: baseline.unresolvedCount,
      revision: /^[a-f0-9]{40,64}$/i.test(revision) ? revision.slice(0, 12) : null,
      hotspots: baseline.hotspots.length,
      awaitingReview: baseline.hotspots.filter(item => item.status === 'TO_REVIEW').length,
      ...aggregateTasks(tasks), recommendation,
    });
    await event('collection_completed', { slot, report });
  } catch {
    await event('collection_failed', { slot });
    process.exitCode = 1;
  }
}

async function report() {
  if (clock < (mode === 'test' ? '15:00' : '07:00')) return;
  if (!await claim('report')) return;
  const contents = await readFile(evidence, 'utf8').catch(error => {
    if (error.code === 'ENOENT') return '';
    throw error;
  });
  let latest: Notification = { kind: 'RUN_FAILED' };
  let completed = 0;
  for (const line of contents.split('\n')) {
    if (!line) continue;
    try {
      const row = JSON.parse(line);
      if (row.event !== 'collection_completed' || row.shift !== key) continue;
      const validated = dashboard.safeParse(row.report);
      if (validated.success) {
        latest = validated.data;
        completed++;
      }
    } catch {
      // An interrupted write cannot be used as report evidence.
    }
  }
  if (latest.kind === 'REPORT' && !latest.recommendation) {
    try {
      const evidenceUrl = await publishShiftEvidence(key, contents);
      latest = { ...latest, evidenceUrl };
      await event('github_evidence_confirmed', { evidenceUrl });
    } catch {
      await event('github_evidence_not_confirmed');
    }
  }
  await event('report_attempted', { completed, kind: latest.kind });
  try {
    await sendNotification(process.env.DISCORD_WEBHOOK_URL, latest);
    await event('discord_confirmed', { completed, kind: latest.kind });
  } catch {
    await event('discord_not_confirmed', { completed });
    process.exitCode = 1;
  }
}

try {
  await mkdir(logs, { recursive: true });
  await mkdir(state, { recursive: true });
  await (action === 'collect' ? collect() : report());
} catch {
  console.error('Scheduled NightWatch job failed. Check Task Scheduler and the run log.');
  process.exitCode = 1;
}
