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
  OPENCLI_COMMAND: process.env.OPENCLI_COMMAND,
  OPENCLI_SEARCH_LIMIT: process.env.OPENCLI_SEARCH_LIMIT,
  OPENCLI_SEARCH_DELAY_MS: process.env.OPENCLI_SEARCH_DELAY_MS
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
    process.env.OPENCLI_COMMAND = 'opencli';
    process.env.OPENCLI_SEARCH_LIMIT = '1000';
    process.env.OPENCLI_SEARCH_DELAY_MS = '0';

    let runPhase: 'first' | 'second' = 'first';
    const feishuBodies: string[] = [];
    const logs: string[] = [];
    const logger = {
      log: (...args: string[]) => logs.push(args.join(' ')),
      warn: (...args: string[]) => logs.push(`WARN ${args.join(' ')}`),
      error: (...args: string[]) => logs.push(`ERR ${args.join(' ')}`)
    };
    const commandRunner = {
      async run(command: string, args: string[]) {
        expect(command).toBe('opencli');
        if (args[2] === 'open') {
          return {
            exitCode: 0,
            stderr: '',
            stdout: JSON.stringify({ url: String(args[3]), page: 'ENGINEERING' })
          };
        }

        if (args[2] === 'wait') {
          return {
            exitCode: 0,
            stderr: '',
            stdout: 'Waited 2s'
          };
        }

        expect(args[2]).toBe('eval');

        const stars = runPhase === 'first' ? 100 : 120;
        return {
          exitCode: 0,
          stderr: '',
          stdout: JSON.stringify({
            session: 'engineering',
            data: JSON.stringify({
              items: [
                {
                  full_name: 'octo/ai-repo',
                  html_url: 'https://github.com/octo/ai-repo',
                  description: 'AI repo',
                  created_at: '2026-06-10T00:00:00Z',
                  stargazers_count: stars
                }
              ]
            })
          })
        };
      }
    };

    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      if (init?.method === 'POST' && url === 'https://example.com/feishu') {
        const body = typeof init?.body === 'string' ? init.body : '';
        feishuBodies.push(body);
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }

      throw new Error(`Unexpected request: ${url}`);
    };

    runPhase = 'first';
    const first = await runTrendJob({ now: new Date('2026-06-16T00:00:00Z'), commandRunner, fetchImpl, logger });
    expect(first.rankings).toHaveLength(0);
    expect(JSON.parse(readFileSync(outputPath, 'utf8')).previousRunDate).toBeNull();

    runPhase = 'second';
    const second = await runTrendJob({ now: new Date('2026-06-17T00:00:00Z'), commandRunner, fetchImpl, logger });
    expect(second.previousRunDate).toBe('2026-06-16');
    expect(second.rankings).toHaveLength(1);
    expect(second.rankings[0]).toMatchObject({
      fullName: 'octo/ai-repo',
      link: 'https://github.com/octo/ai-repo',
      delta: 20,
      createdAt: '2026-06-10T00:00:00Z'
    });
    expect(feishuBodies).toHaveLength(1);
    expect(feishuBodies[0]).toContain('octo/ai-repo');
    expect(feishuBodies[0]).not.toContain('Errors:');
    expect(JSON.parse(readFileSync(outputPath, 'utf8')).rankings).toHaveLength(1);
    expect(JSON.parse(readFileSync(outputPath, 'utf8')).rankings[0].delta).toBe(20);
    expect(logs.some((line) => line.includes('Starting 1/1 ai'))).toBe(true);
    expect(logs.some((line) => line.includes('Finished 1/1 ai'))).toBe(true);
  });
});
