import { writeDefaultProjectFiles } from './config.js';
import { runTrendJob } from './pipeline.js';
import { LogHelper } from './utils/LogHelper.js';

const DAILY_RUN_HOUR = 10;
const DAILY_RUN_MINUTE = 0;

function parseRunDate(): Date | undefined {
  const value = process.env.RUN_DATE;
  if (!value) {
    return undefined;
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Invalid RUN_DATE: ${value}`);
  }

  return parsed;
}

export function getNextDailyRunTime(from: Date): Date {
  const next = new Date(from);
  next.setDate(next.getDate() + 1);
  next.setHours(DAILY_RUN_HOUR, DAILY_RUN_MINUTE, 0, 0);
  return next;
}

export interface StartDailyModeOptions {
  now?: Date;
  runTrendJobImpl?: typeof runTrendJob;
  setTimeoutImpl?: typeof setTimeout;
}

export async function startDailyMode(options: StartDailyModeOptions = {}) {
  const startTime = options.now ?? new Date();
  const runTrendJobImpl = options.runTrendJobImpl ?? runTrendJob;
  const setTimeoutImpl = options.setTimeoutImpl ?? setTimeout;

  const scheduleNextRun = (scheduledTime: Date) => {
    const delayMs = Math.max(0, scheduledTime.getTime() - Date.now());
    setTimeoutImpl(() => {
      void (async () => {
        await runTrendJobImpl({ now: scheduledTime });
        scheduleNextRun(getNextDailyRunTime(scheduledTime));
      })();
    }, delayMs);
  };

  await runTrendJobImpl({ now: startTime });
  scheduleNextRun(getNextDailyRunTime(startTime));
}

async function runDailyMode(now: Date | undefined) {
  const startTime = now ?? new Date();
  await startDailyMode({ now: startTime });
}

async function main() {
  const [, , command = 'run'] = process.argv;
  const now = parseRunDate();

  if (command === 'init') {
    await writeDefaultProjectFiles();
    LogHelper.log('Initialized default project files.');
    process.exit(0);
    return;
  }

  if (command === 'watch') {
    const intervalMinutes = Number(process.env.WATCH_INTERVAL_MINUTES ?? '1440');
    if (!Number.isFinite(intervalMinutes) || intervalMinutes <= 0) {
      throw new Error('WATCH_INTERVAL_MINUTES must be a positive number');
    }

    const runOnce = async () => {
      await runTrendJob({ now });
    };

    await runOnce();
    setInterval(() => {
      void runOnce();
    }, intervalMinutes * 60 * 1000);
    return;
  }

  if (command === 'daily') {
    await runDailyMode(now);
    return;
  }

  await runTrendJob({ now });
  process.exit(0);
}

main().catch((error) => {
  LogHelper.error('CLI failed', error instanceof Error ? error.stack ?? error.message : String(error));
  process.exit(1);
});
