import { randomUUID } from 'node:crypto';
import { appendFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Dashboard } from '../integrations/discord/discordSchemas.ts';

type Event =
  | { kind: 'fix_started'; draftRequested: boolean }
  | { kind: 'baseline_read'; revision: string | null; gate: Dashboard['gate']; findings: number }
  | { kind: 'agent_completed'; role: 'Analyst' | 'Triage' | 'Reporter' }
  | { kind: 'triage_completed'; priority: Dashboard['priority'] }
  | { kind: 'candidate_verified'; edits: number; files: number }
  | { kind: 'draft_published'; number: number }
  | { kind: 'discord_confirmed' }
  | { kind: 'run_completed' }
  | { kind: 'run_failed'; phase: 'baseline' | 'triage' | 'verification' | 'publication' | 'delivery' | 'finalization' };

export type FixEvidenceSnapshot = { runId: string; jsonl: string; markdown: string };

function summarize(event: Event): string {
  switch (event.kind) {
    case 'fix_started': return event.draftRequested ? 'Draft-enabled fix run started.' : 'Local candidate run started.';
    case 'baseline_read': return `SonarQube baseline ${event.revision ?? 'unavailable'} · gate ${event.gate} · ${event.findings} vulnerabilities.`;
    case 'agent_completed': return `${event.role} result validated.`;
    case 'triage_completed': return `Review queue · P1: ${event.priority.P1}, P2: ${event.priority.P2}, P3: ${event.priority.P3}.`;
    case 'candidate_verified': return `Local .NET build, targeted checks, and Git diff checks passed · ${event.edits} proposed edits across ${event.files} files.`;
    case 'draft_published': return `Draft PR #${event.number} confirmed.`;
    case 'discord_confirmed': return 'Discord delivery confirmed.';
    case 'run_completed': return 'Fix run completed.';
    case 'run_failed': return `Run stopped during ${event.phase}.`;
  }
}

export async function createFixEvidence(root: string) {
  const runId = randomUUID();
  const filename = `fix-${new Date().toISOString().slice(0, 10)}-${runId}.jsonl`;
  const logs = join(root, 'runs', 'logs');
  const path = join(logs, filename);
  await mkdir(logs, { recursive: true });
  await writeFile(path, '', { flag: 'wx', mode: 0o600 });
  const rows: { at: string; text: string; json: string }[] = [];

  return {
    filename,
    async record(event: Event) {
      const at = new Date().toISOString();
      const json = JSON.stringify({ ...event, at, runId }) + '\n';
      await appendFile(path, json);
      rows.push({ at, text: summarize(event), json });
    },
    snapshot(): FixEvidenceSnapshot {
      const markdown = [
        '### Run evidence',
        '',
        `Run ID: \`${runId}\``,
        '',
        '| UTC | Recorded step |',
        '| --- | --- |',
        ...rows.map(row => `| ${row.at} | ${row.text} |`),
        '',
        'The candidate requires a separate SonarQube rescan. Human review is required before merging.',
      ].join('\n');
      return { runId, jsonl: rows.map(row => row.json).join(''), markdown };
    },
  };
}
