import { writeDefaultProjectFiles } from './config.js';
import { runTrendJob } from './pipeline.js';
import { LogHelper } from './utils/LogHelper.js';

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

  await runTrendJob({ now });
  process.exit(0);
}

main().catch((error) => {
  LogHelper.error('CLI failed', error instanceof Error ? error.stack ?? error.message : String(error));
  process.exit(1);
});
