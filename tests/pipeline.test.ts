import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { runTrendJob } from '../src/pipeline.js';

const savedEnv = {
  DATABASE_URL: process.env.DATABASE_URL,
  OUTPUT_PATH: process.env.OUTPUT_PATH,
  ROOT_TERMS_PATH: process.env.ROOT_TERMS_PATH,
  SCORING_PATH: process.env.SCORING_PATH,
  FEISHU_WEBHOOK_URL: process.env.FEISHU_WEBHOOK_URL,
  GITHUB_TOKEN: process.env.GITHUB_TOKEN,
  GITHUB_SEARCH_DELAY_MS: process.env.GITHUB_SEARCH_DELAY_MS
};

function restoreEnv() {
  for (const [key, value] of Object.entries(savedEnv)) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
}

describe.sequential('runTrendJob', () => {
  afterEach(() => {
    restoreEnv();
  });

  it('builds an initial snapshot and then a ranked report on the next day', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'github-trending-pipeline-'));
    const dbPath = path.join(dir, 'trend.sqlite');
    const outputPath = path.join(dir, 'latest.json');
    const rootTermsPath = path.join(dir, 'root-terms.json');
    const scoringPath = path.join(dir, 'scoring.json');

    writeFileSync(rootTermsPath, JSON.stringify(['ai']), 'utf8');
    writeFileSync(scoringPath, JSON.stringify({ growthRateWeight: 0.6, absoluteDeltaWeight: 0.4 }), 'utf8');

    process.env.DATABASE_URL = dbPath;
    process.env.OUTPUT_PATH = outputPath;
    process.env.ROOT_TERMS_PATH = rootTermsPath;
    process.env.SCORING_PATH = scoringPath;
    process.env.FEISHU_WEBHOOK_URL = 'https://example.com/feishu';
    process.env.GITHUB_TOKEN = 'test-token';
    process.env.GITHUB_SEARCH_DELAY_MS = '0';

    let runPhase: 'first' | 'second' = 'first';
    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      if (init?.method === 'POST' && url === 'https://example.com/feishu') {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }

      if (url.startsWith('https://api.github.com/search/repositories')) {
        const stars = runPhase === 'first' ? 100 : 120;
        const createdAt = '2026-06-10T00:00:00Z';

        return new Response(
          JSON.stringify({
            items: [
              {
                full_name: 'octo/ai-repo',
                html_url: 'https://github.com/octo/ai-repo',
                description: 'AI repo',
                created_at: createdAt,
                stargazers_count: stars
              }
            ]
          }),
          {
            status: 200,
            headers: {
              'Content-Type': 'application/json'
            }
          }
        );
      }

      throw new Error(`Unexpected request: ${url}`);
    };

    runPhase = 'first';
    const first = await runTrendJob({ now: new Date('2026-06-16T00:00:00Z'), fetchImpl, logger: console });
    expect(first.rankings).toHaveLength(0);
    expect(JSON.parse(readFileSync(outputPath, 'utf8')).previousRunDate).toBeNull();

    runPhase = 'second';
    const second = await runTrendJob({ now: new Date('2026-06-17T00:00:00Z'), fetchImpl, logger: console });
    expect(second.previousRunDate).toBe('2026-06-16');
    expect(second.rankings).toHaveLength(1);
    expect(second.rankings[0]).toMatchObject({
      fullName: 'octo/ai-repo',
      link: 'https://github.com/octo/ai-repo',
      delta: 20,
      createdAt: '2026-06-10T00:00:00Z'
    });
    expect(JSON.parse(readFileSync(outputPath, 'utf8')).rankings).toHaveLength(1);
    expect(JSON.parse(readFileSync(outputPath, 'utf8')).rankings[0].delta).toBe(20);
  });
});
