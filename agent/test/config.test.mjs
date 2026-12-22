import assert from 'node:assert/strict';
import test from 'node:test';
import { loadConfig, loadScanConfig } from '../src/config.ts';

const env = {
  SONAR_HOST_URL: 'http://127.0.0.1:9000',
  SONAR_MAIN_PROJECT_KEY: 'main',
  SONAR_CANDIDATE_PROJECT_KEY: 'candidate',
  SONAR_TOKEN: 'test-only-sonar',
  GITHUB_REPOSITORY: 'owner/repo',
  GITHUB_TOKEN: 'test-only-github',
  DISCORD_WEBHOOK_URL: 'https://discord.com/api/webhooks/123/test-only-discord',
  NIGHTSHIFT_MAX_HOURS: '8',
  NIGHTSHIFT_MAX_FIX_ATTEMPTS: '3',
  NIGHTSHIFT_MAX_SONAR_RETRIES: '0',
};

test('parses limits, including zero retries, and drops unrelated variables', () => {
  const config = loadConfig({ ...env, OTHER: 'ignored' });
  assert.equal(config.NIGHTSHIFT_MAX_HOURS, 8);
  assert.equal(config.NIGHTSHIFT_MAX_FIX_ATTEMPTS, 3);
  assert.equal(config.NIGHTSHIFT_MAX_SONAR_RETRIES, 0);
  assert.ok(!('OTHER' in config));
});

test('manual scan needs only local Sonar settings and caps retries', () => {
  const { SONAR_HOST_URL, SONAR_MAIN_PROJECT_KEY, SONAR_TOKEN, NIGHTSHIFT_MAX_SONAR_RETRIES } = env;
  const settings = { SONAR_HOST_URL, SONAR_MAIN_PROJECT_KEY, SONAR_TOKEN, NIGHTSHIFT_MAX_SONAR_RETRIES };
  assert.equal(loadScanConfig(settings).NIGHTSHIFT_MAX_SONAR_RETRIES, 0);
  assert.throws(() => loadScanConfig({ ...settings, SONAR_HOST_URL: 'https://example.org' }), /SONAR_HOST_URL/);
  assert.throws(() => loadScanConfig({ ...settings, NIGHTSHIFT_MAX_SONAR_RETRIES: '6' }), /RETRIES/);
  assert.throws(() => loadScanConfig({ ...settings, SONAR_TOKEN: '' }), /SONAR_TOKEN/);
});

test('requires each variable', () => {
  for (const key of Object.keys(env)) {
    assert.throws(() => loadConfig({ ...env, [key]: undefined }), new RegExp(key));
  }
});

test('rejects malformed settings without disclosing values', () => {
  for (const [key, value] of [
    ['SONAR_TOKEN', '   '], ['SONAR_HOST_URL', 'not-a-url'],
    ['SONAR_HOST_URL', 'http://user:private@localhost'],
    ['SONAR_CANDIDATE_PROJECT_KEY', 'main'], ['GITHUB_REPOSITORY', 'repo'],
    ['DISCORD_WEBHOOK_URL', 'https://example.org/private'],
    ['NIGHTSHIFT_MAX_HOURS', '0'], ['NIGHTSHIFT_MAX_HOURS', '1.5'],
    ['NIGHTSHIFT_MAX_FIX_ATTEMPTS', '0'], ['NIGHTSHIFT_MAX_SONAR_RETRIES', '-1'],
    ['NIGHTSHIFT_MAX_SONAR_RETRIES', ''], ['NIGHTSHIFT_MAX_SONAR_RETRIES', '2x'],
  ]) {
    assert.throws(() => loadConfig({ ...env, [key]: value }), {
      message: `Missing or invalid configuration: ${key}`,
    });
  }
});
