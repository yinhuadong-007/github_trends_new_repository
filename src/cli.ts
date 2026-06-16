import { writeDefaultProjectFiles } from './config.js';
import { runTrendJob } from './pipeline.js';

async function main() {
  const [, , command = 'run'] = process.argv;

  if (command === 'init') {
    await writeDefaultProjectFiles();
    console.log('Initialized default project files.');
    return;
  }

  if (command === 'watch') {
    const intervalMinutes = Number(process.env.WATCH_INTERVAL_MINUTES ?? '1440');
    if (!Number.isFinite(intervalMinutes) || intervalMinutes <= 0) {
      throw new Error('WATCH_INTERVAL_MINUTES must be a positive number');
    }

    const runOnce = async () => {
      await runTrendJob();
    };

    await runOnce();
    setInterval(() => {
      void runOnce();
    }, intervalMinutes * 60 * 1000);
    return;
  }

  await runTrendJob();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack ?? error.message : String(error));
  process.exitCode = 1;
});
