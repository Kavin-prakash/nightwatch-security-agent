import type { Dashboard } from './discordSchemas.ts';
import { CLOUD_MAIN_URL } from '../sonar/sonarClient.ts';

const actions = {
  'review-controls': 'Review access controls',
  'review-data-handling': 'Review data handling',
  'review-configuration': 'Review configuration',
  'manual-review': 'Review findings manually',
};
const focus = { access: 'Access', data: 'Data', configuration: 'Configuration', input: 'Input', other: 'Other' };
const gates = { OK: 'Passed', ERROR: 'Failed', WARN: 'Warning', NONE: 'Not configured' };

export function aggregateTasks(tasks: ReadonlyArray<{
  severity: keyof Dashboard['severity']; priority: keyof Dashboard['priority'];
}>) {
  const severity = { BLOCKER: 0, CRITICAL: 0, MAJOR: 0, MINOR: 0, INFO: 0 };
  const priority = { P1: 0, P2: 0, P3: 0 };
  for (const task of tasks) {
    severity[task.severity]++;
    priority[task.priority]++;
  }
  return { severity, priority };
}

export function reportEmbed(report: Dashboard) {
  const { gate, candidate, recommendation, severity, priority } = report;
  const { P1, P2, P3 } = priority;
  const total = P1 + P2 + P3;
  const urgent = P1 > 0 || severity.BLOCKER > 0 || severity.CRITICAL > 0 || gate === 'ERROR';
  const review = total > 0 || report.awaitingReview > 0 || gate !== 'OK';
  const status = urgent ? '🔴 Action required' : review ? '🟠 Review needed' : '🟢 No open vulnerabilities';
  const mode = candidate?.draft ? 'Draft PR' : candidate ? 'Local candidate' : 'Read-only';
  const fields = [
    { name: 'Open issues', value: `**${report.issues}** · all types`, inline: true },
    { name: 'Vulnerabilities', value: `**${total}** · ${P1} urgent`, inline: true },
    { name: 'Hotspots', value: `**${report.hotspots}** · ${report.awaitingReview} to review`, inline: true },
    { name: 'SonarQube severity', value: [
      `Blocker **${severity.BLOCKER}**`, `Critical **${severity.CRITICAL}**`, `Major **${severity.MAJOR}**`,
      `Minor **${severity.MINOR}**`, `Info **${severity.INFO}**`,
    ].join('  ·  '), inline: false },
    { name: 'AI review queue', value: `🔴 P1 **${P1}** urgent\n🟠 P2 **${P2}** normal\n🔵 P3 **${P3}** low`, inline: true },
    { name: 'Next action', value: recommendation
      ? `**${focus[recommendation.focus]}**\n${actions[recommendation.action]}`
      : report.awaitingReview ? 'Review pending security hotspots.'
      : gate !== 'OK' ? 'Check the SonarQube quality gate.' : 'No vulnerability triage required.', inline: true },
  ];
  if (candidate) {
    const link = candidate.draft
      ? `[Review draft #${candidate.draft}](https://github.com/Kavin-prakash/nightwatch-security-agent/pull/${candidate.draft})`
      : 'Local only · no PR published';
    fields.push({ name: 'Candidate verification', inline: false,
      value: `**${candidate.edits}** proposed edits · Local checks passed\nSonarQube rescan pending · ${link}` });
  }
  if (report.source === 'sonarqube-cloud-main') {
    fields.push({ name: 'Analysis source', value: `[SonarQube Cloud · main](${CLOUD_MAIN_URL})`, inline: false });
  }
  if (report.evidenceUrl) {
    fields.push({ name: 'Run evidence', value: `[View run log on GitHub](${report.evidenceUrl})`, inline: false });
  }
  return {
    author: { name: 'NIGHTWATCH  /  nightwatch-security-agent' },
    title: 'Security report',
    description: `**${status}**\nQuality gate: **${gates[gate]}**  ·  ${mode}`,
    color: urgent ? 0xdc3545 : review ? 0xe99721 : 0x169b73,
    fields,
    footer: { text: `SonarQube baseline · ${report.revision ?? 'revision unavailable'} · ${candidate ? 'Not rescanned' : 'No code changed'}` },
  };
}
