import type { ModelProvider } from '@future-agi/omega-core';
import { configuredModel, TeamError, triage } from './agents/team.ts';
import { tirionProvider } from './agents/tirion.ts';
import { directOpenAI, DirectError } from './agents/openai.ts';
import { discordWebhook, loadScanConfig } from './config.ts';
import { createSonarClient } from './integrations/sonar/sonarClient.ts';
import { SonarError } from './integrations/sonar/sonarErrors.ts';
import { fileURLToPath } from 'node:url';
import { checkRevision, prepareCandidate } from './remediation/candidate.ts';
import { publishDraft } from './remediation/draft.ts';
import { CandidateError } from './remediation/fixes.ts';
import { options } from './remediation/options.ts';
import { DiscordError, sendNotification } from './integrations/discord/discordClient.ts';
import { aggregateTasks } from './integrations/discord/reportEmbed.ts';
import type { Dashboard } from './integrations/discord/discordSchemas.ts';
import { message } from './integrations/discord/discordMessages.ts';
import { createFixEvidence } from './state/fixEvidence.ts';

let evidence: Awaited<ReturnType<typeof createFixEvidence>> | undefined;
let phase: 'baseline' | 'triage' | 'verification' | 'publication' | 'delivery' | 'finalization' = 'baseline';

function demo() {
  const replies = [
    [{ ref: 1, category: 'other' }, { ref: 2, category: 'data' }],
    [{ ref: 1, priority: 'P3' }, { ref: 2, priority: 'P1' }],
    { focus: 'data', action: 'review-data-handling' },
  ];
  const provider: ModelProvider = {
    id: 'fixture', supports: ['text'],
    generate: async () => ({ content: JSON.stringify(replies.shift()) }),
  };
  const sample = { file: 'example.cs', message: 'Fixture only', rule: 'other' };
  return triage([
    { ...sample, id: 'one', severity: 'MINOR' },
    { ...sample, id: 'two', severity: 'CRITICAL' },
  ], provider.id, provider);
}

async function main() {
  const { mode, fix, draft, notify } = options(process.argv.slice(2));
  if (mode === '--dry-run') {
    console.log('OFFLINE DEMO — synthetic findings and scripted Omega responses. No live AI.');
    console.log(JSON.stringify(await demo(), null, 2));
    return;
  }
  if (notify && !discordWebhook.safeParse(process.env.DISCORD_WEBHOOK_URL).success) {
    throw new DiscordError('Missing or invalid DISCORD_WEBHOOK_URL');
  }
  const model = mode === '--openai' ? directOpenAI(process.env) :
    mode === '--tirion' ? null : configuredModel(process.env.OMEGA_MODEL);
  let config;
  try {
    config = loadScanConfig();
  } catch {
    throw new TeamError('Invalid SonarQube settings. Check npm run scan first.');
  }
  const root = fileURLToPath(new URL('../../', import.meta.url));
  if (fix) {
    evidence = await createFixEvidence(root);
    await evidence.record({ kind: 'fix_started', draftRequested: draft });
    console.log('Run log:', `runs/logs/${evidence.filename}`);
  }
  const baseline = await createSonarClient(config).scan();
  const revision = baseline.analysis.revision ?? '';
  await evidence?.record({
    kind: 'baseline_read',
    revision: /^[a-f0-9]{40,64}$/i.test(revision) ? revision : null,
    gate: baseline.gate, findings: baseline.findings.length,
  });
  if (fix && baseline.findings.length) {
    await checkRevision(root, baseline.analysis.revision ?? '');
  }
  const provider = model === null ? tirionProvider(AbortSignal.timeout(120_000)) : undefined;
  phase = 'triage';
  const { tasks, recommendation } = await triage(baseline.findings, model ?? provider!.id, provider,
    evidence ? role => evidence!.record({ kind: 'agent_completed', role }) : undefined);
  const counts = aggregateTasks(tasks);
  await evidence?.record({ kind: 'triage_completed', priority: counts.priority });
  console.log(JSON.stringify({
    mode: draft ? 'draft' : fix ? 'local-candidate' : 'read-only', revision: /^[a-f0-9]{40,64}$/i.test(revision) ? revision : null,
    gate: baseline.gate, unresolvedIssues: baseline.unresolvedCount,
    vulnerabilities: baseline.findings.length, hotspots: baseline.hotspots.length,
    tasks, recommendation,
  }, null, 2));
  const event: Dashboard = {
    kind: 'REPORT', gate: baseline.gate, issues: baseline.unresolvedCount,
    revision: /^[a-f0-9]{40,64}$/i.test(revision) ? revision.slice(0, 12) : null,
    hotspots: baseline.hotspots.length,
    awaitingReview: baseline.hotspots.filter(item => item.status === 'TO_REVIEW').length,
    ...counts, recommendation,
  };
  if (fix && tasks.length) {
    phase = 'verification';
    const candidate = await prepareCandidate(root, revision,
      tasks.map(task => baseline.findings[task.ref - 1]!));
    await evidence!.record({ kind: 'candidate_verified', edits: candidate.count, files: candidate.files.length });
    console.log(candidate.body);
    phase = 'publication';
    const number = draft ? await publishDraft(candidate, evidence!.snapshot()) : undefined;
    if (number) {
      console.log('Draft PR:', `https://github.com/Kavin-prakash/nightwatch-security-agent/pull/${number}`);
      await evidence!.record({ kind: 'draft_published', number });
    }
    event.candidate = { edits: candidate.count, draft: number };
  }
  if (notify) {
    phase = 'delivery';
    await sendNotification(process.env.DISCORD_WEBHOOK_URL, event);
    console.log('Discord confirmed delivery.');
    await evidence?.record({ kind: 'discord_confirmed' });
  } else console.log('Discord preview only:', message(event));
  phase = 'finalization';
  await evidence?.record({ kind: 'run_completed' });
}

try {
  await main();
} catch (error) {
  await evidence?.record({ kind: 'run_failed', phase }).catch(() => {
    console.error('Could not append the failure record to the local run log.');
  });
  console.error(error instanceof CandidateError || error instanceof DiscordError || error instanceof DirectError || error instanceof TeamError || error instanceof SonarError ? error.message : 'NightWatch failed');
  process.exitCode = 1;
}
