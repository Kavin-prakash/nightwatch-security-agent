import { setTimeout as sleep } from 'node:timers/promises';
import { z } from 'zod';
import type { ScanConfig } from '../../config.ts';
import * as schemas from './sonarSchemas.ts';
import { mapFinding } from './findingMapper.ts';
import { SonarError } from './sonarErrors.ts';

export const CLOUD_PROJECT = 'Kavin-prakash_nightwatch-security-agent';
export const CLOUD_MAIN_URL = `https://sonarcloud.io/summary/overall?id=${CLOUD_PROJECT}&branch=main`;

export function createCloudSonarClient(request = fetch) {
  return client({
    SONAR_HOST_URL: 'https://sonarcloud.io',
    SONAR_MAIN_PROJECT_KEY: CLOUD_PROJECT,
    NIGHTSHIFT_MAX_SONAR_RETRIES: 2,
  }, request, 'main');
}

export function createSonarClient(config: ScanConfig, request = fetch) {
  return client(config, request);
}

function client(config: Omit<ScanConfig, 'SONAR_TOKEN'> & { SONAR_TOKEN?: string },
  request: typeof fetch, branch?: 'main') {
  const project = config.SONAR_MAIN_PROJECT_KEY;
  const base = config.SONAR_HOST_URL.replace(/\/+$/, '');
  const retries = config.NIGHTSHIFT_MAX_SONAR_RETRIES;

  async function get<T>(operation: string, schema: z.ZodType<T>, params: Record<string, string> = {}) {
    const url = new URL(`${base}/api/${operation}`);
    url.search = new URLSearchParams(params).toString();
    for (let attempt = 0; ; attempt++) {
      if (attempt) await sleep(250 * 2 ** (attempt - 1));
      try {
        const response = await request(url, {
          method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(10_000),
          ...(config.SONAR_TOKEN ? { headers: { Authorization: `Bearer ${config.SONAR_TOKEN}` } } : {}),
        });
        if (!response.ok) {
          await response.body?.cancel();
          if (attempt < retries && [408, 429, 500, 502, 503, 504].includes(response.status)) continue;
          throw new SonarError(operation, `HTTP ${response.status}`);
        }
        const result = schema.safeParse(await response.json());
        if (!result.success) throw new SonarError(operation, 'invalid or unsupported response');
        return result.data;
      } catch (error) {
        if (error instanceof SonarError) throw error;
        if (error instanceof SyntaxError) throw new SonarError(operation, 'invalid JSON');
        if (attempt >= retries) throw new SonarError(operation, 'connection failed or timed out');
      }
    }
  }

  async function pages<T extends { project: string; key: string }>(
    list: 'issues' | 'hotspots', item: z.ZodType<T>, params: Record<string, string>,
  ) {
    const operation = `${list}/search`;
    const schema = z.object({ paging: schemas.paging, [list]: z.array(item) });
    const rows = new Map<string, T>();
    let total: number | undefined;
    for (let page = 1; ; page++) {
      const result = await get(operation, schema, { ...params, p: String(page), ps: '100' });
      const paging = result.paging as z.infer<typeof schemas.paging>;
      const batch = result[list] as T[];
      total ??= paging.total;
      if (paging.pageIndex !== page || paging.total !== total || total > 10_000 ||
          batch.length !== Math.min(paging.pageSize, total - rows.size)) {
        throw new SonarError(operation, 'incomplete or changed result set');
      }
      for (const row of batch) {
        if (row.project !== project || rows.has(row.key)) {
          throw new SonarError(operation, 'unexpected project or duplicate result');
        }
        rows.set(row.key, row);
      }
      if (rows.size === total) return [...rows.values()];
    }
  }

  async function latestAnalysis() {
    const { analyses } = await get('project_analyses/search', schemas.analyses, { project, ps: '1', ...(branch ? { branch } : {}) });
    if (!analyses[0]) throw new SonarError('project_analyses/search', 'no completed analysis');
    return analyses[0];
  }

  async function scan() {
    if (!branch) {
      const { status } = await get('system/status', schemas.health);
      if (status !== 'UP') throw new SonarError('system/status', 'server not ready');
      const { valid } = await get('authentication/validate', schemas.auth);
      if (!valid) throw new SonarError('authentication/validate', 'invalid credentials');
      const details = await get('components/show', schemas.project, { component: project });
      if (details.component.key !== project) throw new SonarError('components/show', 'project mismatch');
    }
    const analysis = await latestAnalysis();
    const issues = await pages('issues', schemas.issue, branch
      ? { componentKeys: project, branch, resolved: 'false' } : { components: project, resolved: 'false' });
    const hotspots = await pages('hotspots', schemas.hotspot, branch ? { projectKey: project, branch } : { project });
    const gate = await get('qualitygates/project_status', schemas.gate, { analysisId: analysis.key });
    const metrics = await get('measures/component', schemas.metrics, {
      component: project, metricKeys: schemas.metricKeys.join(','), ...(branch ? { branch } : {}),
    });
    if (metrics.component.key !== project) throw new SonarError('measures/component', 'project mismatch');
    if ((await latestAnalysis()).key !== analysis.key) {
      throw new SonarError('project_analyses/search', 'analysis changed during scan; rerun');
    }
    return {
      analysis, gate: gate.projectStatus.status, measures: metrics.component.measures,
      findings: issues.filter(item => item.type === 'VULNERABILITY').map(mapFinding),
      unresolvedCount: issues.length, hotspots,
    };
  }

  return { scan };
}
