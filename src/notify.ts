import { RankedRepository } from './types.js';

export function formatFeishuText(runDate: string, rankings: RankedRepository[]): string {
  const lines = [`GitHub trending report: ${runDate}`, `Top ${Math.min(rankings.length, 20)} repositories:`];
  rankings.slice(0, 20).forEach((repo, index) => {
    lines.push(
      `${index + 1}. ${repo.fullName} | score=${repo.score.toFixed(4)} | delta=${repo.delta} | stars=${repo.stargazersCount} | ${repo.link}`
    );
  });

  return lines.join('\n');
}

export async function sendFeishuWebhook(webhookUrl: string, text: string, fetchImpl: typeof fetch = globalThis.fetch) {
  if (!fetchImpl) {
    throw new Error('Fetch is not available in this runtime');
  }

  const response = await fetchImpl(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      msg_type: 'text',
      content: { text }
    })
  });

  if (!response.ok) {
    throw new Error(`Feishu webhook failed with ${response.status}`);
  }
}
