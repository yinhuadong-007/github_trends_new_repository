import { TrendRunReport } from './types.js';

export function formatFeishuText(report: TrendRunReport): string {
  return JSON.stringify({
    totalNewRepositories: report.totalNewRepositories,
    repositories: report.repositories
  }, null, 2);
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
