import assert from 'node:assert/strict';
import test from 'node:test';
import { createSonarClient } from '../src/integrations/sonar/sonarClient.ts';

const config = {
  SONAR_HOST_URL: 'http://127.0.0.1:9000', SONAR_MAIN_PROJECT_KEY: 'main',
  SONAR_TOKEN: 'private-test-value', NIGHTSHIFT_MAX_SONAR_RETRIES: 0,
};
const issue = {
  key: 'a', rule: 'rule', component: 'main:src/File.cs', project: 'main',
  type: 'VULNERABILITY', severity: 'MAJOR', message: 'example', line: 3,
};
const analysis = { key: 'analysis', date: '2026-01-01T00:00:00+0000', revision: 'abc' };

function fixture(override = {}) {
  const calls = [];
  const request = async (url, options) => {
    calls.push({ url, options });
    const page = Number(url.searchParams.get('p'));
    const paging = { pageIndex: page, pageSize: 1, total: 2 };
    const data = {
      '/api/system/status': { status: 'UP' },
      '/api/authentication/validate': { valid: true },
      '/api/components/show': { component: { key: 'main', qualifier: 'TRK' } },
      '/api/project_analyses/search': { analyses: [analysis] },
      '/api/issues/search': { paging, issues: [page === 1 ? issue : { ...issue, key: 'b', type: 'BUG' }] },
      '/api/hotspots/search': { paging, hotspots: [{ project: 'main', key: String(page), status: 'TO_REVIEW' }] },
      '/api/qualitygates/project_status': { projectStatus: { status: 'ERROR' } },
      '/api/measures/component': { component: { key: 'main', measures: [{ metric: 'vulnerabilities', value: '1' }] } },
      ...override,
    }[url.pathname];
    return typeof data === 'function' ? data() : Response.json(data);
  };
  return { calls, scan: createSonarClient(config, request).scan };
}

test('authenticated GETs paginate both lists and keep bugs and hotspots out of vulnerabilities', async () => {
  const { calls, scan } = fixture();
  const report = await scan();
  assert.equal(report.unresolvedCount, 2);
  assert.deepEqual(report.findings, [{ id: 'a', rule: 'rule', file: 'src/File.cs', severity: 'MAJOR', message: 'example', line: 3 }]);
  assert.equal(report.hotspots.length, 2);
  assert.equal(report.gate, 'ERROR');
  assert.equal(report.analysis.revision, 'abc');
  assert.equal(report.measures[0].value, '1');
  for (const { url, options } of calls) {
    assert.equal(options.method, 'GET');
    assert.equal(options.redirect, 'manual');
    assert.equal(options.headers.Authorization, `Bearer ${config.SONAR_TOKEN}`);
    assert.ok(!url.href.includes(config.SONAR_TOKEN));
    if (url.pathname === '/api/issues/search') assert.equal(url.searchParams.get('components'), 'main');
    if (url.pathname === '/api/hotspots/search') assert.equal(url.searchParams.get('project'), 'main');
  }
});

test('authentication and authorization failures stop before returning partial findings', async () => {
  const { scan, calls } = fixture({ '/api/authentication/validate': { valid: false } });
  await assert.rejects(scan(), /invalid credentials/);
  assert.equal(calls.length, 2);
  const denied = fixture({ '/api/components/show': () => new Response(config.SONAR_TOKEN, { status: 403 }) });
  await assert.rejects(denied.scan(), { message: 'SonarQube components/show: HTTP 403' });
});

test('malformed JSON, missing history and unsupported issues never count as clean scans', async () => {
  await assert.rejects(fixture({ '/api/system/status': () => new Response(config.SONAR_TOKEN) }).scan(),
    { message: 'SonarQube system/status: invalid JSON' });
  await assert.rejects(fixture({ '/api/project_analyses/search': { analyses: [] } }).scan(), /no completed analysis/);
  const paging = { pageIndex: 1, pageSize: 100, total: 1 };
  for (const issues of [[], [{ ...issue, severity: config.SONAR_TOKEN }], [{ ...issue, project: 'other' }]]) {
    await assert.rejects(fixture({ '/api/issues/search': { paging, issues } }).scan(), error =>
      error.message.startsWith('SonarQube issues/search:') && !error.message.includes(config.SONAR_TOKEN));
  }
});

test('rejects results spanning different analyses', async () => {
  let version = 0;
  const { scan } = fixture({
    '/api/project_analyses/search': () => Response.json({ analyses: [{ ...analysis, key: String(++version) }] }),
  });
  await assert.rejects(scan(), /analysis changed/);
});

test('bounds retries and hides transport errors and server bodies', async () => {
  let attempts = 0;
  const client = createSonarClient({ ...config, NIGHTSHIFT_MAX_SONAR_RETRIES: 1 }, async () => {
    if (++attempts === 1) return new Response(config.SONAR_TOKEN, { status: 503 });
    throw new Error(config.SONAR_TOKEN);
  });
  await assert.rejects(client.scan(), { message: 'SonarQube system/status: connection failed or timed out' });
  assert.equal(attempts, 2);
});
