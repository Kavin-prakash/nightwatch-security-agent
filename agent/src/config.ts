import { z } from 'zod';

const required = z.string().trim().min(1);
const projectKey = required.regex(/^[\w.:-]+$/).refine(key => /\D/.test(key));
const integer = z.string().trim().regex(/^\d+$/).transform(Number).pipe(z.int());
const positive = integer.refine(value => value > 0);

const settings = z.object({
  SONAR_HOST_URL: z.url({ protocol: /^https?$/ }).refine(value => {
    const url = URL.parse(value);
    return url !== null && !url.username && !url.password && !url.search && !url.hash;
  }),
  SONAR_MAIN_PROJECT_KEY: projectKey,
  SONAR_CANDIDATE_PROJECT_KEY: projectKey,
  SONAR_TOKEN: required,
  GITHUB_REPOSITORY: required.regex(/^[\w-]+\/[\w.-]+$/),
  GITHUB_TOKEN: required,
  DISCORD_WEBHOOK_URL: z.url({ protocol: /^https$/ }).refine(value => {
    const url = URL.parse(value);
    return url?.hostname === 'discord.com' && !url.username && !url.password &&
      /^\/api\/webhooks\/\d+\/[\w-]+$/.test(url.pathname);
  }),
  NIGHTSHIFT_MAX_HOURS: positive,
  NIGHTSHIFT_MAX_FIX_ATTEMPTS: positive,
  NIGHTSHIFT_MAX_SONAR_RETRIES: integer,
});

export const discordWebhook = settings.shape.DISCORD_WEBHOOK_URL.refine(value => {
  const url = URL.parse(value);
  return url !== null && !url.port && !url.search && !url.hash;
});

const scanSchema = settings.pick({
  SONAR_HOST_URL: true,
  SONAR_MAIN_PROJECT_KEY: true,
  SONAR_TOKEN: true,
  NIGHTSHIFT_MAX_SONAR_RETRIES: true,
}).extend({ NIGHTSHIFT_MAX_SONAR_RETRIES: integer.pipe(z.int().max(5)) })
  .refine(config => {
    const url = URL.parse(config.SONAR_HOST_URL);
    return url !== null && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  }, { path: ['SONAR_HOST_URL'] });

export type ScanConfig = z.infer<typeof scanSchema>;

export function loadScanConfig(env: NodeJS.ProcessEnv = process.env): ScanConfig {
  const result = scanSchema.safeParse(env);
  if (!result.success) {
    const keys = new Set(result.error.issues.map(issue => issue.path[0]));
    throw new Error(`Missing or invalid scan configuration: ${[...keys].join(', ')}`);
  }
  return result.data;
}

const configSchema = settings.refine(config => config.SONAR_MAIN_PROJECT_KEY !== config.SONAR_CANDIDATE_PROJECT_KEY, {
  path: ['SONAR_CANDIDATE_PROJECT_KEY'],
});

export type Config = z.infer<typeof configSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = configSchema.safeParse(env);
  if (!result.success) {
    const keys = new Set(result.error.issues.map(issue => issue.path[0]));
    throw new Error(`Missing or invalid configuration: ${[...keys].join(', ')}`);
  }
  return result.data;
}
