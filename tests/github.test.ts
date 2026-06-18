import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { buildWindowsCommandLine, collectRepositoriesFromSearch, resolveWindowsOpenCliInvocation } from '../src/github.js';

describe('github search', () => {
  it('quotes Windows arguments that need it so github search URLs keep ampersands and percents intact', () => {
    expect(
      buildWindowsCommandLine('opencli', [
        'browser',
        'engineering',
        'open',
        'https://github.com/search?q=engineering%20created%3A%3E%3D2026-05-17&type=repositories&s=best-match&o=desc&p=1'
      ])
    ).toBe(
      'opencli browser engineering open https://github.com/search?q=engineering%20created%3A%3E%3D2026-05-17^^^&type=repositories^^^&s=best-match^^^&o=desc^^^&p=1'
    );
  });

  it('does not route the default opencli command through cmd.exe string parsing on Windows', () => {
    const source = fs.readFileSync(new URL('../src/github.ts', import.meta.url), 'utf8');

    expect(source).toContain('const invocation = resolveWindowsOpenCliInvocation(command, args);');
    expect(source).not.toContain('function buildWindowsCmdLine');
    expect(source).not.toContain('function escapeWindowsCmdArg');
  });

  it('keeps browser eval JavaScript as one argument when bypassing cmd.exe parsing', () => {
    if (process.platform !== 'win32') {
      return;
    }

    const apiUrl = 'https://api.github.com/search/repositories?q=ai%20created%3A%3E%3D2026-05-17&sort=stars&order=desc&per_page=100&page=1';
    const script = `(async function(){ const response = await fetch('${apiUrl}'); return response.ok; })()`;
    const result = spawnSync(process.execPath, [
      '-e',
      'process.stdout.write(JSON.stringify(process.argv.slice(1)))',
      'browser',
      'engineering',
      'eval',
      script
    ], { encoding: 'utf8' });

    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual(['browser', 'engineering', 'eval', script]);
  });

  it('resolves the npm opencli shim to node plus the OpenCLI main module on Windows', () => {
    const script = '(async function(){ return "https://api.github.com/search/repositories?q=ai&sort=stars"; })()';

    const invocation = resolveWindowsOpenCliInvocation('opencli', ['browser', 'engineering', 'eval', script], {
      APPDATA: 'C:\\Users\\AAA\\AppData\\Roaming'
    });

    expect(invocation).toEqual({
      command: process.execPath,
      args: [
        'C:\\Users\\AAA\\AppData\\Roaming\\npm\\node_modules\\@jackwener\\opencli\\dist\\src\\main.js',
        'browser',
        'engineering',
        'eval',
        script
      ]
    });
  });

  it('collects repositories from browser engineering output and filters repositories older than 30 days', async () => {
    const calls: Array<{ command: string; args: string[] }> = [];
    const originalGithubToken = process.env.GITHUB_TOKEN;
    process.env.GITHUB_TOKEN = 'ghp_dummytoken';
    let result;

    try {
      const commandRunner = {
        async run(command: string, args: string[]) {
          calls.push({ command, args });

          if (args[2] === 'open') {
            return {
              exitCode: 0,
              stderr: '',
              stdout: JSON.stringify({
                url: String(args[3]),
                page: 'ENGINEERING'
              })
            };
          }

          if (args[2] === 'wait') {
            return {
              exitCode: 0,
              stderr: '',
              stdout: 'Waited 2s'
            };
          }

          return {
            exitCode: 0,
            stderr: '',
            stdout: JSON.stringify({
              session: 'engineering',
              data: JSON.stringify({
                items: [
                  {
                    full_name: 'a/keep-me',
                    html_url: 'https://github.com/a/keep-me',
                    description: 'keep',
                    created_at: '2026-06-01T00:00:00Z',
                    stargazers_count: 100
                  },
                  {
                    full_name: 'a/drop-me',
                    html_url: 'https://github.com/a/drop-me',
                    description: 'drop',
                    created_at: '2026-04-01T00:00:00Z',
                    stargazers_count: 50
                  }
                ]
              })
            })
          };
        }
      };

      result = await collectRepositoriesFromSearch('ai', {
        commandRunner,
        createdAfter: new Date('2026-05-17T00:00:00Z'),
        snapshotDate: '2026-06-16',
        openCliCommand: 'opencli',
        searchLimit: 1000
      });
    } finally {
      if (originalGithubToken === undefined) {
        delete process.env.GITHUB_TOKEN;
      } else {
        process.env.GITHUB_TOKEN = originalGithubToken;
      }
    }

    expect(calls.map((call) => call.args[2])).toEqual(['open', 'wait', 'eval', 'eval']);
    expect(calls[0].command).toBe('opencli');
    expect(calls[0].args.slice(0, 3)).toEqual(['browser', 'engineering', 'open']);
    expect(calls[0].args[3]).toContain('https://github.com/search?');
    expect(calls[2].args[3]).toContain('https://api.github.com/search/repositories?');
    expect(calls[2].args[3]).toContain('"Authorization":"Bearer ghp_dummytoken"');
    expect(calls[2].args[3]).not.toContain('stars%3A800..10000');
    expect(calls[2].args[3]).toContain('created%3A%3E%3D2026-05-17');
    expect(result.totalFetched).toBe(1);
    expect(result.repositories).toHaveLength(1);
    expect(result.repositories[0]).toMatchObject({
      fullName: 'a/keep-me',
      link: 'https://github.com/a/keep-me',
      stargazersCount: 100,
      description: 'keep',
      createdAt: '2026-06-01T00:00:00Z',
      term: 'ai',
      snapshotDate: '2026-06-16'
    });
  });

  it('only returns repositories that are not already in the keyword baseline and stops after two pages', async () => {
    const calls: Array<{ command: string; args: string[] }> = [];
    const page1 = [
      {
        full_name: 'a/already-seen',
        html_url: 'https://github.com/a/already-seen',
        description: 'seen',
        created_at: '2026-06-01T00:00:00Z',
        stargazers_count: 100
      },
      {
        full_name: 'a/new-one',
        html_url: 'https://github.com/a/new-one',
        description: 'new',
        created_at: '2026-06-02T00:00:00Z',
        stargazers_count: 90
      }
    ];
    const page2 = [
      {
        full_name: 'a/page-two-only',
        html_url: 'https://github.com/a/page-two-only',
        description: 'page two',
        created_at: '2026-06-03T00:00:00Z',
        stargazers_count: 80
      }
    ];

    const commandRunner = {
      async run(command: string, args: string[]) {
        calls.push({ command, args });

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

        const page = String(args[3]).includes('page=2') ? page2 : page1;
        return {
          exitCode: 0,
          stderr: '',
          stdout: JSON.stringify({
            session: 'engineering',
            data: JSON.stringify({ items: page })
          })
        };
      }
    };

    const result = await collectRepositoriesFromSearch('ai', {
      commandRunner,
      createdAfter: new Date('2026-05-17T00:00:00Z'),
      snapshotDate: '2026-06-16',
      openCliCommand: 'opencli',
      searchLimit: 1000,
      baselineRepositoryNames: new Set(['a/already-seen'])
    });

    expect(calls.filter((call) => call.args[2] === 'eval')).toHaveLength(2);
    expect(calls.some((call) => call.args[3].includes('page=3'))).toBe(false);
    expect(result.totalFetched).toBe(3);
    expect(result.repositories.map((repo) => repo.fullName)).toEqual(['a/new-one', 'a/page-two-only']);
  });
});
