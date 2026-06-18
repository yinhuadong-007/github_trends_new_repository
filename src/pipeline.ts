import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { collectRepositoriesFromSearch } from './github.js';
import { TrendDatabase } from './db.js';
import { computeTopRepositories } from './scoring.js';
import { formatFeishuText, sendFeishuWebhook } from './notify.js';
import { ensureDirectories, loadRootTerms, loadScoringConfig, loadRuntimeConfig } from './config.js';
import { LogHelper } from './utils/LogHelper.js';
import { CommandRunner, RankedRepository, RepoSnapshot } from './types.js';

function toDateString(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function subtractDays(date: Date, days: number): Date {
  return new Date(date.getTime() - days * 24 * 60 * 60 * 1000);
}

function sortSnapshots(repos: RepoSnapshot[]): RepoSnapshot[] {
  return [...repos].sort((a, b) => {
    if (b.stargazersCount !== a.stargazersCount) {
      return b.stargazersCount - a.stargazersCount;
    }
    return a.fullName.localeCompare(b.fullName);
  });
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface RunTrendJobOptions {
  now?: Date;
  fetchImpl?: typeof fetch;
  logger?: Pick<Console, 'log' | 'warn' | 'error'>;
  commandRunner?: CommandRunner;
}

export async function runTrendJob(options: RunTrendJobOptions = {}) {
  const now = options.now ?? new Date();
  const logger = options.logger ?? LogHelper;
  const runtimeConfig = loadRuntimeConfig();
  const rootTerms = await loadRootTerms(runtimeConfig.rootTermsPath);
  const scoring = await loadScoringConfig(runtimeConfig.scoringPath);
  await ensureDirectories();
  const requestDelayMs = runtimeConfig.openCliSearchDelayMs;

  const db = await TrendDatabase.open(runtimeConfig.databasePath);
  const runDate = toDateString(now);
  const cutoffDate = subtractDays(now, 30);
  const allFetched: RepoSnapshot[] = [];
  const errors: string[] = [];

  try {
    for (const [index, term] of rootTerms.entries()) {
      const position = `${index + 1}/${rootTerms.length}`;
      logger.log(`Starting ${position} ${term}`);
      let fetchedForTerm = 0;
      let failed = false;

      try {
        const repos = await collectRepositoriesFromSearch(term, {
          commandRunner: options.commandRunner,
          createdAfter: cutoffDate,
          openCliCommand: runtimeConfig.openCliCommand,
          searchLimit: runtimeConfig.openCliSearchLimit,
          snapshotDate: runDate,
        });
        fetchedForTerm = repos.length;
        allFetched.push(...repos);
      } catch (error) {
        failed = true;
        const message = error instanceof Error ? error.message : String(error);
        errors.push(`${term}: ${message}`);
        logger.warn(message);
      } finally {
        logger.log(`Finished ${position} ${term}${failed ? ' with error' : ''}: ${fetchedForTerm} repositories`);

        if (requestDelayMs > 0) {
          await sleep(requestDelayMs);
        }
      }
    }

    const deduped = new Map<string, RepoSnapshot>();
    for (const repo of allFetched) {
      const existing = deduped.get(repo.fullName);
      if (!existing || repo.stargazersCount > existing.stargazersCount) {
        deduped.set(repo.fullName, repo);
      }
    }

    const currentSnapshots = sortSnapshots([...deduped.values()]);
    db.insertSnapshots(runDate, currentSnapshots);

    const previousRunDate = db.getLatestSnapshotDateBefore(runDate);
    let rankings: RankedRepository[] = [];
    if (previousRunDate) {
      const previousSnapshots = db.listSnapshotsByDate(previousRunDate);
      const currentFromDb = db.listSnapshotsByDate(runDate);
      rankings = computeTopRepositories(currentFromDb, previousSnapshots, scoring, 20);
      db.insertRankings(runDate, rankings);
    }

    const output = {
      runDate,
      cutoffDate: toDateString(cutoffDate),
      rootTerms,
      totalFetched: allFetched.length,
      totalStored: currentSnapshots.length,
      previousRunDate,
      rankings,
      errors
    };

    await mkdir(path.dirname(runtimeConfig.outputPath), { recursive: true });
    await writeFile(runtimeConfig.outputPath, JSON.stringify(output, null, 2), 'utf8');

    logger.log(`Fetched ${allFetched.length} repositories, stored ${currentSnapshots.length}.`);
    if (rankings.length > 0) {
      logger.log(formatFeishuText(runDate, rankings));
    } else {
      logger.log(`No ranking generated for ${runDate}.`);
    }

    if (runtimeConfig.feishuWebhookUrl && rankings.length > 0) {
      try {
        await sendFeishuWebhook(runtimeConfig.feishuWebhookUrl, formatFeishuText(runDate, rankings), options.fetchImpl);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        errors.push(`feishu: ${message}`);
        logger.warn(message);
      }
    }

    return output;
  } finally {
    db.close();
  }
}
