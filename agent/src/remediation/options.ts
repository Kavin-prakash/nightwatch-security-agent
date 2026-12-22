import { CandidateError } from './fixes.ts';

export function options(args: string[]) {
  const flags = new Set(args);
  const modes = ['--tirion', '--openai', '--dry-run'];
  const allowed = [...modes, '--fix', '--draft', '--notify'];
  if (flags.size !== args.length || args.some(flag => !allowed.includes(flag)) ||
      modes.filter(mode => flags.has(mode)).length > 1 || (flags.has('--dry-run') && flags.size > 1)) {
    throw new CandidateError('Choose one provider. --dry-run must be used alone.');
  }
  if (flags.has('--draft') && !flags.has('--fix')) throw new CandidateError('--draft requires --fix.');
  return { mode: modes.find(mode => flags.has(mode)), fix: flags.has('--fix'),
    draft: flags.has('--draft'), notify: flags.has('--notify') };
}
