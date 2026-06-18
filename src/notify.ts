import { TrendRunReport } from './types.js';

export function formatFeishuText(report: TrendRunReport): string {
  const lines = [
    `GitHub trending report: ${report.runDate}`,
    `Run timestamp: ${report.runTimestamp}`,
    `Output file: ${report.outputFile}`,
    `New repositories: ${report.totalNewRepositories}`,
    `Seeded terms: ${report.seededTerms.length ? report.seededTerms.join(', ') : 'none'}`
  ];

  if (report.repositories.length > 0) {
    lines.push('');
    lines.push('Repositories:');
    report.repositories.slice(0, 20).forEach((repo, index) => {
      lines.push(`${index + 1}. ${repo.fullName} | stars=${repo.stargazersCount} | ${repo.link}`);
    });
  }

  if (report.errors.length > 0) {
    lines.push('');
    lines.push(`Errors: ${report.errors.join(' | ')}`);
  }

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
