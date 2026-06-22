import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { collectRepositoriesFromSearch } from './github.js';
import { TrendDatabase } from './db.js';
import { ensureDirectories, loadRootTerms, loadRuntimeConfig } from './config.js';
import { formatFeishuText, sendFeishuWebhook } from './notify.js';
import { LogHelper } from './utils/LogHelper.js';
import { formatLocalDateForFile, formatLocalTimestampForFile } from './utils/local-time.js';
import { CommandRunner, RepoSnapshot, TrendRunReport } from './types.js';

function toDateString(date: Date): string {
  return formatLocalDateForFile(date);
}

function toTimestampString(date: Date): string {
  return formatLocalTimestampForFile(date);
}

function sortSnapshots(repos: RepoSnapshot[]): RepoSnapshot[] {
  return [...repos].sort((a, b) => {
    if (b.stargazersCount !== a.stargazersCount) {
      return b.stargazersCount - a.stargazersCount;
    }
    return a.fullName.localeCompare(b.fullName);
  });
}

function dedupeSnapshots(repos: RepoSnapshot[]): RepoSnapshot[] {
  const deduped = new Map<string, RepoSnapshot>();
  for (const repo of repos) {
    const existing = deduped.get(repo.fullName);
    if (!existing || repo.stargazersCount > existing.stargazersCount) {
      deduped.set(repo.fullName, repo);
    }
  }

  return sortSnapshots([...deduped.values()]);
}

function shouldPersistSnapshot(repo: RepoSnapshot): boolean {
  return repo.stargazersCount > 500;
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

export async function runTrendJob(options: RunTrendJobOptions = {}): Promise<TrendRunReport> {
  const now = options.now ?? new Date();
  const logger = options.logger ?? LogHelper;
  const runtimeConfig = loadRuntimeConfig();
  const rootTerms = await loadRootTerms(runtimeConfig.rootTermsPath);
  await ensureDirectories();
  const requestDelayMs = runtimeConfig.openCliSearchDelayMs;

  const db = await TrendDatabase.open(runtimeConfig.databasePath);
  const runDate = toDateString(now);
  const runTimestamp = toTimestampString(now);
  const outputDirectory = path.dirname(runtimeConfig.outputPath);
  const outputFile = path.join(outputDirectory, `${runTimestamp}.json`);
  const cutoffDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const allNewRepositories: RepoSnapshot[] = [];
  const errors: string[] = [];
  const seededTerms: string[] = [];
  let totalFetched = 0;

  try {
    for (const [index, term] of rootTerms.entries()) {
      const position = `${index + 1}/${rootTerms.length}`;
      logger.log(`Starting ${position} ${term}`);

      let fetchedForTerm = 0;
      let failed = false;

      try {
        const baselineExists = db.hasKeywordBaseline(term);
        const baselineRepositoryNames = baselineExists ? db.listKeywordBaselineNames(term) : undefined;
        const result = await collectRepositoriesFromSearch(term, {
          commandRunner: options.commandRunner,
          createdAfter: cutoffDate,
          openCliCommand: runtimeConfig.openCliCommand,
          searchLimit: runtimeConfig.openCliSearchLimit,
          snapshotDate: runDate,
          baselineRepositoryNames
        });

        fetchedForTerm = result.totalFetched;
        totalFetched += result.totalFetched;

        const persistableRepositories = result.repositories.filter(shouldPersistSnapshot);

        if (!baselineExists) {
          if (persistableRepositories.length > 0) {
            seededTerms.push(term);
            db.insertKeywordBaselineNames(
              term,
              persistableRepositories.map((repo) => repo.fullName),
              runTimestamp
            );
          }
        } else if (persistableRepositories.length > 0) {
          db.insertKeywordBaselineNames(
            term,
            persistableRepositories.map((repo) => repo.fullName),
            runTimestamp
          );
          allNewRepositories.push(...result.repositories);
        }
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

    const repositories = dedupeSnapshots(allNewRepositories);
    const output: TrendRunReport = {
      runDate,
      runTimestamp,
      outputFile,
      rootTerms,
      totalFetched,
      totalNewRepositories: repositories.length,
      repositories,
      seededTerms,
      errors
    };

    await mkdir(outputDirectory, { recursive: true });
    await writeFile(outputFile, JSON.stringify(output, null, 2), 'utf8');

    logger.log(`Fetched ${totalFetched} repositories, wrote ${repositories.length} new repositories to ${outputFile}.`);

    if (runtimeConfig.feishuWebhookUrl) {
      try {
        await sendFeishuWebhook(runtimeConfig.feishuWebhookUrl, formatFeishuText(output), options.fetchImpl);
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
