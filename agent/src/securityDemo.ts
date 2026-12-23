import { SecurityFinding } from './contracts.ts';
import { triage } from './agents/team.ts';
import { aggregateTasks } from './integrations/discord/reportEmbed.ts';

// Fictional review scenarios, not source locations or live scanner output.
const scenarios = [
  ['access', 'BLOCKER', 'Invoice ownership check missing'],
  ['access', 'CRITICAL', 'Tenant boundary not enforced on exports'],
  ['access', 'CRITICAL', 'Admin action lacks a role check'],
  ['access', 'MAJOR', 'Expired session remains active'],
  ['access', 'MAJOR', 'Invitation grants excessive permissions'],
  ['access', 'MAJOR', 'Account recovery skips identity confirmation'],
  ['access', 'MINOR', 'Inactive reviewer retains dashboard access'],
  ['access', 'MINOR', 'Guest permissions lack an expiry date'],
  ['data', 'BLOCKER', 'Backup archive is publicly readable'],
  ['data', 'CRITICAL', 'Session credentials included in telemetry'],
  ['data', 'MAJOR', 'Customer identifiers in diagnostics'],
  ['data', 'MAJOR', 'Report cache shared across users'],
  ['data', 'MAJOR', 'Download link has no expiration'],
  ['data', 'MAJOR', 'Notification includes private account details'],
  ['data', 'MINOR', 'Audit records exceed retention policy'],
  ['data', 'MINOR', 'Profile preview lacks field masking'],
  ['configuration', 'CRITICAL', 'Administrative console exposed outside trusted network'],
  ['configuration', 'MAJOR', 'Debug response enabled in release settings'],
  ['configuration', 'MAJOR', 'Storage bucket allows anonymous listing'],
  ['configuration', 'MAJOR', 'Session cookie lacks transport restriction'],
  ['configuration', 'MAJOR', 'Unrestricted cross-origin policy'],
  ['configuration', 'MINOR', 'Missing browser framing policy'],
  ['configuration', 'MINOR', 'Verbose service version banner'],
  ['configuration', 'MINOR', 'Missing content type enforcement header'],
  ['input', 'BLOCKER', 'Untrusted import selects a system command'],
  ['input', 'CRITICAL', 'Upload destination outside allowed folder'],
  ['input', 'MAJOR', 'Redirect destination not validated'],
  ['input', 'MAJOR', 'Attachment type not checked'],
  ['input', 'MAJOR', 'Unbounded document nesting'],
  ['input', 'MAJOR', 'Search pattern has no execution limit'],
  ['input', 'MAJOR', 'Report preview lacks output encoding'],
  ['input', 'MINOR', 'Missing pagination size limit'],
] as const;

const findings = scenarios.map(([category, severity, message], i) => SecurityFinding.parse({
  id: `DEMO-${String(i + 1).padStart(2, '0')}`, rule: `demo:${category}`, severity,
  file: `simulation/${category}/${i + 1}.cs`, message,
}));
const replies = [
  scenarios.map(([category], i) => ({ ref: i + 1, category })),
  findings.map(({ severity }, i) => ({
    ref: i + 1, priority: severity === 'MINOR' ? 'P3' : severity === 'MAJOR' ? 'P2' : 'P1',
  })),
  { focus: 'access', action: 'review-controls' },
];
const { tasks, recommendation } = await triage(findings, 'fixture', {
  id: 'fixture', supports: ['text'],
  generate: async () => ({ content: JSON.stringify(replies.shift()) }),
});
console.log(JSON.stringify({
  mode: 'offline-simulation', total: findings.length, ...aggregateTasks(tasks), recommendation,
  tasks: tasks.map(({ ref, priority, category }) => ({ ...findings[ref - 1], priority, category })),
}, null, 2));
