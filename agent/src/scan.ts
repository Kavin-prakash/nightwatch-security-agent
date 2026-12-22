import { loadScanConfig } from './config.ts';
import { createSonarClient } from './integrations/sonar/sonarClient.ts';
import { SonarError } from './integrations/sonar/sonarErrors.ts';
import { metricKeys } from './integrations/sonar/sonarSchemas.ts';

function main() {
  let config;
  try {
    config = loadScanConfig();
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Invalid scan settings');
    process.exitCode = 1;
    return;
  }
  return createSonarClient(config).scan().then(report => {
    const revision = report.analysis.revision ?? '';
    console.log('NightWatch — existing SonarQube analysis');
    console.log('Revision:', /^[a-f0-9]{40,64}$/i.test(revision) ? revision.slice(0, 12) : 'unavailable');
    console.log('Quality gate:', report.gate);
    console.log('Unresolved issues (all types):', report.unresolvedCount);
    console.log('Unresolved vulnerabilities:', report.findings.length);
    console.log('Security hotspots:', report.hotspots.length);
    console.log('Awaiting review:', report.hotspots.filter(h => h.status === 'TO_REVIEW').length);
    for (const key of metricKeys) {
      console.log(`${key}:`, report.measures.find(m => m.metric === key)?.value ?? 'unavailable');
    }
  });
}

try {
  await main();
} catch (error) {
  console.error(error instanceof SonarError ? error.message : 'Scan failed');
  process.exitCode = 1;
}
