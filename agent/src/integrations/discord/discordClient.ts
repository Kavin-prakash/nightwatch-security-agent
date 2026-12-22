import { discordWebhook } from '../../config.ts';
import { reportEmbed } from './reportEmbed.ts';
import { message } from './discordMessages.ts';
import { Notification, receipt } from './discordSchemas.ts';

export class DiscordError extends Error {}

export async function sendNotification(webhook: string | undefined, event: Notification, request = fetch) {
  const target = discordWebhook.safeParse(webhook);
  if (!target.success) throw new DiscordError('Missing or invalid DISCORD_WEBHOOK_URL');
  const parsed = Notification.safeParse(event);
  if (!parsed.success) throw new DiscordError('Invalid Discord notification');

  const payload = parsed.data.kind === 'REPORT'
    ? { embeds: [reportEmbed(parsed.data)] } : { content: message(parsed.data) };
  const url = new URL(target.data);
  url.searchParams.set('wait', 'true');
  // Do not retry an uncertain POST: Discord may already have delivered it.
  try {
    const response = await request(url, {
      method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(10_000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, allowed_mentions: { parse: [] } }),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new DiscordError(`Discord webhook: HTTP ${response.status}`);
    }
    if (!receipt.safeParse(await response.json()).success) {
      throw new DiscordError('Discord delivery not confirmed');
    }
  } catch (error) {
    if (error instanceof DiscordError) throw error;
    throw new DiscordError('Discord delivery not confirmed; check the channel before retrying');
  }
}
