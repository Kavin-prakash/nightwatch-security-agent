import { DiscordError, sendNotification } from './integrations/discord/discordClient.ts';

try {
  await sendNotification(process.env.DISCORD_WEBHOOK_URL, { kind: 'TEST' });
  console.log('Discord confirmed the NightWatch test message.');
} catch (error) {
  console.error(error instanceof DiscordError ? error.message : 'Discord test failed');
  process.exitCode = 1;
}
