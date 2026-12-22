import { z } from 'zod';

const responseSchema = z.object({
  status: z.literal('completed'),
  output: z.array(z.discriminatedUnion('type', [
    z.object({ type: z.literal('reasoning') }),
    z.object({ type: z.literal('message'), content: z.array(z.object({
      type: z.literal('output_text'), text: z.string(),
    })).min(1) }),
  ])),
});

export class DirectError extends Error {}

export function directOpenAI(env: NodeJS.ProcessEnv, request = fetch) {
  const model = env.OPENAI_MODEL?.trim();
  const key = env.OPENAI_API_KEY?.trim();
  if (!model || !/^[a-zA-Z0-9][\w.-]*$/.test(model)) {
    throw new DirectError('Set OPENAI_MODEL to an API model ID without the openai: prefix.');
  }
  if (!key) throw new DirectError('Set OPENAI_API_KEY for direct mode.');

  return async (instructions: string, input: string, signal: AbortSignal) => {
    const response = await request('https://api.openai.com/v1/responses', {
      method: 'POST', redirect: 'error', signal,
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, instructions, input, stream: false, store: false }),
    }).catch(() => {
      throw new DirectError(signal.aborted ? 'Team deadline reached.' : 'Could not reach OpenAI. Check network and proxy settings.');
    });
    if (response.status === 404) {
      throw new DirectError('HTTP 404: check OPENAI_MODEL and API project access.');
    }
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      if (response.status === 429) {
        // Match known categories only; never print the provider body or raw headers.
        const tags = [body?.error?.code, body?.error?.type];
        if (tags.includes('insufficient_quota') || tags.includes('billing_hard_limit_reached')) {
          throw new DirectError('HTTP 429: API quota exhausted. Check OpenAI billing and project limits before retrying.');
        }
        const retry = response.headers.get('retry-after');
        const seconds = retry && /^\d{1,8}$/.test(retry) ? Number(retry) : undefined;
        const reason = tags.includes('rate_limit_exceeded')
          ? 'OpenAI rate limit reached. Check request and token limits.'
          : 'Cause unspecified. Check OpenAI API billing, quota and rate limits.';
        const wait = seconds !== undefined ? ` Wait at least ${seconds} seconds before retrying.` : '';
        throw new DirectError(`HTTP 429: ${reason}${wait}`);
      }
      throw Object.assign(new Error(), { status: response.status });
    }
    const parsed = responseSchema.safeParse(await response.json().catch(() => null));
    if (!parsed.success) throw new DirectError('OpenAI response was incomplete, refused or invalid.');
    const content = parsed.data.output.flatMap(item => item.type === 'message' ? item.content : []);
    return { content: content.map(part => part.text).join('') };
  };
}
