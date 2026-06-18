import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { runTrendJob } from '../src/pipeline.js';

const savedEnv = {
  DATABASE_URL: process.env.DATABASE_URL,
  OUTPUT_PATH: process.env.OUTPUT_PATH,
  ROOT_TERMS_PATH: process.env.ROOT_TERMS_PATH,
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

  it('seeds the keyword baseline on the first run and writes timestamped json reports', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'github-trending-pipeline-'));
    const dbPath = path.join(dir, 'trend.sqlite');
    const outputPath = path.join(dir, 'latest.json');
    const rootTermsPath = path.join(dir, 'root-terms.json');

    writeFileSync(rootTermsPath, JSON.stringify(['ai']), 'utf8');

    process.env.DATABASE_URL = dbPath;
    process.env.OUTPUT_PATH = outputPath;
    process.env.ROOT_TERMS_PATH = rootTermsPath;
    process.env.FEISHU_WEBHOOK_URL = 'https://example.com/feishu';
    process.env.OPENCLI_COMMAND = 'opencli';
    process.env.OPENCLI_SEARCH_LIMIT = '1000';
    process.env.OPENCLI_SEARCH_DELAY_MS = '0';

    let runPhase: 'first' | 'second' = 'first';
    const logs: string[] = [];
    const feishuBodies: string[] = [];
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

        const page1Items = runPhase === 'first'
          ? [
              {
                full_name: 'octo/ai-repo',
                html_url: 'https://github.com/octo/ai-repo',
                description: 'AI repo',
                created_at: '2026-06-10T00:00:00Z',
                stargazers_count: 100
              },
              {
                full_name: 'octo/ai-repo-two',
                html_url: 'https://github.com/octo/ai-repo-two',
                description: 'AI repo two',
                created_at: '2026-06-09T00:00:00Z',
                stargazers_count: 95
              }
            ]
          : [
              {
                full_name: 'octo/ai-repo',
                html_url: 'https://github.com/octo/ai-repo',
                description: 'AI repo',
                created_at: '2026-06-10T00:00:00Z',
                stargazers_count: 120
              },
              {
                full_name: 'octo/ai-repo-two',
                html_url: 'https://github.com/octo/ai-repo-two',
                description: 'AI repo two',
                created_at: '2026-06-09T00:00:00Z',
                stargazers_count: 100
              },
              {
                full_name: 'octo/ai-repo-three',
                html_url: 'https://github.com/octo/ai-repo-three',
                description: 'AI repo three',
                created_at: '2026-06-08T00:00:00Z',
                stargazers_count: 80
              }
            ];

        const page2Items = runPhase === 'first'
          ? [
              {
                full_name: 'octo/ai-repo-three',
                html_url: 'https://github.com/octo/ai-repo-three',
                description: 'AI repo three',
                created_at: '2026-06-08T00:00:00Z',
                stargazers_count: 88
              }
            ]
          : [
              {
                full_name: 'octo/ai-repo-four',
                html_url: 'https://github.com/octo/ai-repo-four',
                description: 'AI repo four',
                created_at: '2026-06-07T00:00:00Z',
                stargazers_count: 70
              }
            ];

        const payload = String(args[3]).includes('page=2') ? page2Items : page1Items;
        return {
          exitCode: 0,
          stderr: '',
          stdout: JSON.stringify({
            session: 'engineering',
            data: JSON.stringify({ items: payload })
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

    const logger = {
      log: (...args: string[]) => logs.push(args.join(' ')),
      warn: (...args: string[]) => logs.push(`WARN ${args.join(' ')}`),
      error: (...args: string[]) => logs.push(`ERR ${args.join(' ')}`)
    };

    runPhase = 'first';
    const first = await runTrendJob({
      now: new Date('2026-06-16T08:09:10Z'),
      commandRunner,
      fetchImpl,
      logger
    });

    const firstOutputFile = path.join(dir, '2026-06-16-08-09-10.json');
    expect(first.repositories).toHaveLength(0);
    expect(first.outputFile).toBe(firstOutputFile);
    expect(JSON.parse(readFileSync(firstOutputFile, 'utf8'))).toMatchObject({
      runDate: '2026-06-16',
      runTimestamp: '2026-06-16-08-09-10',
      totalFetched: 3,
      totalNewRepositories: 0,
      repositories: []
    });
    expect(JSON.parse(readFileSync(firstOutputFile, 'utf8'))).not.toHaveProperty('rankings');
    expect(feishuBodies).toHaveLength(1);
    const firstFeishu = JSON.parse(feishuBodies[0]) as { content?: { text?: string } };
    expect(firstFeishu.content?.text).toContain('GitHub trending report: 2026-06-16');
    expect(firstFeishu.content?.text).toContain(firstOutputFile);

    runPhase = 'second';
    const second = await runTrendJob({
      now: new Date('2026-06-17T08:09:10Z'),
      commandRunner,
      fetchImpl,
      logger
    });

    const secondOutputFile = path.join(dir, '2026-06-17-08-09-10.json');
    expect(second.outputFile).toBe(secondOutputFile);
    expect(second.repositories).toHaveLength(1);
    expect(second.repositories[0]).toMatchObject({
      fullName: 'octo/ai-repo-four',
      link: 'https://github.com/octo/ai-repo-four',
      createdAt: '2026-06-07T00:00:00Z',
      term: 'ai'
    });
    expect(JSON.parse(readFileSync(secondOutputFile, 'utf8'))).toMatchObject({
      runDate: '2026-06-17',
      runTimestamp: '2026-06-17-08-09-10',
      totalFetched: 4,
      totalNewRepositories: 1,
      repositories: [
        {
          fullName: 'octo/ai-repo-four'
        }
      ]
    });
    expect(JSON.parse(readFileSync(secondOutputFile, 'utf8'))).not.toHaveProperty('rankings');
    expect(feishuBodies).toHaveLength(2);
    const secondFeishu = JSON.parse(feishuBodies[1]) as { content?: { text?: string } };
    expect(secondFeishu.content?.text).toContain('GitHub trending report: 2026-06-17');
    expect(secondFeishu.content?.text).toContain(secondOutputFile);
    expect(readdirSync(dir).filter((name) => /^\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}\.json$/.test(name))).toEqual([
      '2026-06-16-08-09-10.json',
      '2026-06-17-08-09-10.json'
    ]);
    expect(logs.some((line) => line.includes('Starting 1/1 ai'))).toBe(true);
    expect(logs.some((line) => line.includes('Finished 1/1 ai'))).toBe(true);
  });
});
