import type { Notification } from './discordSchemas.ts';
import { reportEmbed } from './reportEmbed.ts';

export function message(event: Notification): string {
  switch (event.kind) {
    case 'REPORT': {
      const embed = reportEmbed(event);
      return [embed.title, embed.description, ...embed.fields.map(f => `${f.name}: ${f.value}`), embed.footer.text].join('\n');
    }
    case 'TEST': return 'NightWatch — Discord webhook test. No agents started.';
    case 'RUN_STARTED': return 'NightWatch — Run started.';
    case 'BASELINE_LOADED': return `NightWatch — Baseline loaded: ${event.issues} unresolved issues.`;
    case 'TRIAGE_COMPLETED': return `NightWatch — Triage complete: ${event.tasks} tasks.`;
    case 'VERIFICATION_FAILED': return 'NightWatch — Candidate verification failed.';
    case 'RUN_RECOVERED': return 'NightWatch — Run resumed from checkpoint.';
    case 'RUN_COMPLETED': return `NightWatch — Run complete. Vulnerabilities: ${event.vulnerabilities}. Hotspots: ${event.hotspots}.`;
    case 'CANDIDATE': return `NightWatch — Baseline vulnerabilities: ${event.baseline}. Candidate edits: ${event.edits}. Local checks passed; rescan pending.` +
      (event.draft ? ` Draft: https://github.com/Kavin-prakash/nightwatch-security-agent/pull/${event.draft}` : ' Local only.');
    case 'RUN_FAILED': return 'NightWatch — Run failed. Check local diagnostics.';
  }
}
