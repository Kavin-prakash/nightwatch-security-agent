import type { z } from 'zod';
import { SecurityFinding } from '../../contracts.ts';
import type { issue } from './sonarSchemas.ts';
import { SonarError } from './sonarErrors.ts';

export function mapFinding(item: z.infer<typeof issue>): SecurityFinding {
  const prefix = `${item.project}:`;
  const file = item.component.startsWith(prefix) ? item.component.slice(prefix.length) : item.component;
  const result = SecurityFinding.safeParse({
    id: item.key, rule: item.rule, severity: item.severity,
    file, line: item.line, message: item.message,
  });
  if (!result.success) throw new SonarError('issues/search', 'unsupported finding');
  return result.data;
}
