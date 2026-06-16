import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { ScoringConfig, RuntimeConfig } from './types.js';

export const projectRoot = process.cwd();

export function resolveProjectPath(...segments: string[]): string {
  return path.join(projectRoot, ...segments);
}

function stripBom(value: string): string {
  return value.replace(/^\uFEFF/, '');
}

export function loadProjectEnv(filePath = resolveProjectPath('.env')) {
  if (!existsSync(filePath)) {
    return;
  }

  const raw = readFileSync(filePath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    const separatorIndex = trimmed.indexOf('=');
    if (separatorIndex <= 0) {
      continue;
    }

    const key = trimmed.slice(0, separatorIndex).trim();
    let value = trimmed.slice(separatorIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
}

export async function ensureDirectories() {
  await mkdir(resolveProjectPath('data'), { recursive: true });
  await mkdir(resolveProjectPath('output'), { recursive: true });
}

export async function loadRootTerms(filePath = resolveProjectPath('config', 'root-terms.json')): Promise<string[]> {
  const raw = await readFile(filePath, 'utf8');
  const parsed = JSON.parse(stripBom(raw)) as unknown;
  if (!Array.isArray(parsed) || parsed.some((item) => typeof item !== 'string' || !item.trim())) {
    throw new Error(`Invalid root terms config: ${filePath}`);
  }
  return parsed.map((item) => item.trim());
}

export async function loadScoringConfig(filePath = resolveProjectPath('config', 'scoring.json')): Promise<ScoringConfig> {
  const raw = await readFile(filePath, 'utf8');
  const parsed = JSON.parse(stripBom(raw)) as Partial<ScoringConfig>;
  const growthRateWeight = Number(parsed.growthRateWeight);
  const absoluteDeltaWeight = Number(parsed.absoluteDeltaWeight);
  if (!Number.isFinite(growthRateWeight) || !Number.isFinite(absoluteDeltaWeight)) {
    throw new Error(`Invalid scoring config: ${filePath}`);
  }
  return { growthRateWeight, absoluteDeltaWeight };
}

export function loadRuntimeConfig(): RuntimeConfig {
  loadProjectEnv();
  return {
    openCliCommand: process.env.OPENCLI_COMMAND || 'opencli',
    openCliSearchLimit: Number(process.env.OPENCLI_SEARCH_LIMIT ?? '1000'),
    openCliSearchDelayMs: Number(process.env.OPENCLI_SEARCH_DELAY_MS ?? '2000'),
    feishuWebhookUrl: process.env.FEISHU_WEBHOOK_URL || undefined,
    databasePath: process.env.DATABASE_URL || resolveProjectPath('data', 'github-trending.sqlite'),
    outputPath: process.env.OUTPUT_PATH || resolveProjectPath('output', 'latest.json'),
    rootTermsPath: process.env.ROOT_TERMS_PATH || resolveProjectPath('config', 'root-terms.json'),
    scoringPath: process.env.SCORING_PATH || resolveProjectPath('config', 'scoring.json')
  };
}

export async function writeDefaultProjectFiles() {
  await ensureDirectories();
  await writeFile(
    resolveProjectPath('.env.example'),
    [
      'OPENCLI_COMMAND=opencli',
      'OPENCLI_SEARCH_LIMIT=1000',
      'OPENCLI_SEARCH_DELAY_MS=2000',
      'FEISHU_WEBHOOK_URL=',
      'DATABASE_URL=',
      'OUTPUT_PATH=',
      'ROOT_TERMS_PATH=',
      'SCORING_PATH='
    ].join('\n') + '\n',
    'utf8'
  );
}
