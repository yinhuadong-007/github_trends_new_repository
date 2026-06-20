import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { getNextDailyRunTime, resolveCliCommand, startDailyMode } from '../src/cli.js';
import type { RunTrendJobOptions } from '../src/pipeline.js';
import type { TrendRunReport } from '../src/types.js';

describe('cli daily mode', () => {
  it('does not force a zero exit on the success path', () => {
    const source = fs.readFileSync(new URL('../src/cli.ts', import.meta.url), 'utf8');

    expect(source).not.toContain('process.exit(0);');
  });

  it('resolves npm --daily flags to daily mode', () => {
    expect(resolveCliCommand(['node', 'cli'], { npm_config_daily: 'true' })).toBe('daily');
    expect(resolveCliCommand(['node', 'cli', '--daily'], {})).toBe('daily');
    expect(resolveCliCommand(['node', 'cli', '--watch'], {})).toBe('watch');
    expect(resolveCliCommand(['node', 'cli', '--init'], {})).toBe('init');
  });

  it('schedules the next run for tomorrow at 10:00', () => {
    const base = new Date('2026-06-18T09:15:00+08:00');
    const next = getNextDailyRunTime(base);

    expect(next.getFullYear()).toBe(2026);
    expect(next.getMonth()).toBe(5);
    expect(next.getDate()).toBe(19);
    expect(next.getHours()).toBe(10);
    expect(next.getMinutes()).toBe(0);
    expect(next.getSeconds()).toBe(0);
  });

  it('runs immediately and then schedules the next daily run', async () => {
    const base = new Date('2026-06-18T09:15:00+08:00');
    const originalNow = Date.now;
    const runCalls: Date[] = [];
    const scheduled: Array<{ delay: number; fn: () => void }> = [];
    const runTrendJobImpl = async (options: RunTrendJobOptions = {}): Promise<TrendRunReport> => {
      runCalls.push(options.now ?? new Date());
      return {
        runDate: '2026-06-18',
        runTimestamp: '2026-06-18-09-15-00',
        outputFile: 'output/2026-06-18-09-15-00.json',
        rootTerms: [],
        totalFetched: 0,
        totalNewRepositories: 0,
        repositories: [],
        seededTerms: [],
        errors: []
      };
    };

    Date.now = () => base.getTime();

    try {
      await startDailyMode({
        now: base,
        runTrendJobImpl,
        setTimeoutImpl: ((fn: () => void, delay?: number) => {
          scheduled.push({
            delay: delay ?? 0,
            fn
          });
          return 0 as unknown as ReturnType<typeof setTimeout>;
        }) as typeof setTimeout
      });

      expect(runCalls).toHaveLength(1);
      expect(runCalls[0].getTime()).toBe(base.getTime());
      expect(scheduled).toHaveLength(1);
      expect(scheduled[0].delay).toBe(getNextDailyRunTime(base).getTime() - base.getTime());

      scheduled[0].fn();
      await Promise.resolve();

      expect(runCalls).toHaveLength(2);
      expect(runCalls[1].getFullYear()).toBe(2026);
      expect(runCalls[1].getMonth()).toBe(5);
      expect(runCalls[1].getDate()).toBe(19);
      expect(runCalls[1].getHours()).toBe(10);
      expect(runCalls[1].getMinutes()).toBe(0);
    } finally {
      Date.now = originalNow;
    }
  });
});
