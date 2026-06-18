import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildWindowsCommandLine, collectRepositoriesFromSearch } from '../src/github.js';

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

  it('uses one Windows command builder so runtime behavior matches the URL escaping test', () => {
    const source = fs.readFileSync(new URL('../src/github.ts', import.meta.url), 'utf8');

    expect(source).toContain('const cmdLine = buildWindowsCommandLine(command, args);');
    expect(source).not.toContain('function buildWindowsCmdLine');
    expect(source).not.toContain('function escapeWindowsCmdArg');
  });

  it('collects repositories from browser engineering output and filters repositories older than 30 days', async () => {
    const calls: Array<{ command: string; args: string[] }> = [];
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

    const result = await collectRepositoriesFromSearch('ai', {
      commandRunner,
      createdAfter: new Date('2026-05-17T00:00:00Z'),
      snapshotDate: '2026-06-16',
      openCliCommand: 'opencli',
      searchLimit: 1000
    });

    expect(calls.map((call) => call.args[2])).toEqual(['open', 'wait', 'eval']);
    expect(calls[0].command).toBe('opencli');
    expect(calls[0].args.slice(0, 3)).toEqual(['browser', 'engineering', 'open']);
    expect(calls[0].args[3]).toContain('https://github.com/search?');
    expect(calls[2].args[3]).toContain('https://api.github.com/search/repositories?');
    expect(calls[2].args[3]).not.toContain('stars%3A800..10000');
    expect(calls[2].args[3]).toContain('created%3A%3E%3D2026-05-17');
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      fullName: 'a/keep-me',
      link: 'https://github.com/a/keep-me',
      stargazersCount: 100,
      description: 'keep',
      createdAt: '2026-06-01T00:00:00Z',
      term: 'ai',
      snapshotDate: '2026-06-16'
    });
  });
});
