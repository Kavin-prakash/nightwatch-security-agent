import { loadConfig } from './config.ts';

try {
  loadConfig();
  console.log('NightWatch configuration valid. No agents started.');
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Configuration validation failed.');
  process.exitCode = 1;
}
