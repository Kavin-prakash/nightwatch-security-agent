import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ModelProvider } from '@future-agi/omega-core';

export class TirionError extends Error {}

export function cliEnvironment(env: NodeJS.ProcessEnv) {
  const allowed = new Set(['PATH', 'PATHEXT', 'SYSTEMROOT', 'WINDIR', 'USERPROFILE', 'HOME',
    'LOCALAPPDATA', 'APPDATA', 'TEMP', 'TMP', 'TMPDIR', 'TIRION_HOME', 'TIRION_SETTINGS_PATH']);
  return Object.fromEntries(Object.entries(env).filter(([key]) => allowed.has(key.toUpperCase())));
}

export const args = [
  '--mode', 'build', '--build-provider-profile', 'chatgpt', '--deny-tool', '*',
  '--no-subagents', '--no-memory-auto-save', '--ephemeral', '--timeout', '90', '--prompt', '-',
];

export function reportArgs(focus: string[], action: string[]) {
  const schema = {
    type: 'object', additionalProperties: false, required: ['focus', 'action'],
    properties: { focus: { type: 'string', enum: focus }, action: { type: 'string', enum: action } },
  };
  return [...args, '--format', 'result-json', '--output-schema', JSON.stringify(schema), '--output-schema-retries', '0'];
}

async function prompt(input: string, signal: AbortSignal, flags: string[]): Promise<string> {
  const cwd = await mkdtemp(join(tmpdir(), 'nightwatch-'));
  try {
    return await new Promise<string>((resolve, reject) => {
      const child = execFile(process.platform === 'win32' ? 'tirion.exe' : 'tirion', flags, {
        cwd, signal, env: cliEnvironment(process.env), windowsHide: true,
        timeout: 100_000, maxBuffer: 512 * 1024, encoding: 'utf8',
      }, (error, stdout) => {
        if (error || !stdout.trim()) reject(new TirionError('Tirion failed. Check the CLI, chatgpt profile, sign-in and plan limits.'));
        else resolve(stdout);
      });
      child.stdin?.on('error', () => reject(new TirionError('Tirion could not read its prompt.')));
      child.stdin?.end(input);
    });
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

// Keep Omega in charge of the roles; only text generation goes to the signed-in CLI.
export function tirionProvider(signal: AbortSignal, invoke = prompt, flags = args): ModelProvider & {
  forReport: (focus: string[], action: string[]) => ModelProvider;
} {
  return {
    forReport: (focus, action) => tirionProvider(signal, invoke, reportArgs(focus, action)),
    id: 'tirion-chatgpt', supports: ['text'],
    async generate(request) {
      const messages = request.messages.map(({ role, content }) => ({
        role, text: typeof content === 'string' ? content : content.map(part => part.type === 'text' ? part.text : '').join(''),
      }));
      const content = await invoke('Follow the role instructions in this JSON transcript. Return only the requested JSON.\n' + JSON.stringify(messages), signal, flags);
      if (!flags.includes('--output-schema')) return { content };
      try {
        const envelope = JSON.parse(content);
        if (!envelope.structured_output || envelope.structured_output_error) throw new Error();
        return { content: JSON.stringify(envelope.structured_output) };
      } catch {
        throw new TirionError('Tirion did not return a validated report. Check structured output support.');
      }
    },
  };
}
