import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ScoringConfig, RuntimeConfig } from './types.js';

const moduleDir = path.dirname(fileURLToPath(import.meta.url));
export const projectRoot = path.resolve(moduleDir, '..');

export function resolveProjectPath(...segments: string[]): string {
  return path.join(projectRoot, ...segments);
}

export async function ensureDirectories() {
  await mkdir(resolveProjectPath('data'), { recursive: true });
  await mkdir(resolveProjectPath('output'), { recursive: true });
}

export async function loadRootTerms(filePath = resolveProjectPath('config', 'root-terms.json')): Promise<string[]> {
  const raw = await readFile(filePath, 'utf8');
  const parsed = JSON.parse(raw) as unknown;
  if (!Array.isArray(parsed) || parsed.some((item) => typeof item !== 'string' || !item.trim())) {
    throw new Error(`Invalid root terms config: ${filePath}`);
  }
  return parsed.map((item) => item.trim());
}

export async function loadScoringConfig(filePath = resolveProjectPath('config', 'scoring.json')): Promise<ScoringConfig> {
  const raw = await readFile(filePath, 'utf8');
  const parsed = JSON.parse(raw) as Partial<ScoringConfig>;
  const growthRateWeight = Number(parsed.growthRateWeight);
  const absoluteDeltaWeight = Number(parsed.absoluteDeltaWeight);
  if (!Number.isFinite(growthRateWeight) || !Number.isFinite(absoluteDeltaWeight)) {
    throw new Error(`Invalid scoring config: ${filePath}`);
  }
  return { growthRateWeight, absoluteDeltaWeight };
}

export function loadRuntimeConfig(): RuntimeConfig {
  return {
    githubToken: process.env.GITHUB_TOKEN || undefined,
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
      'GITHUB_TOKEN=',
      'FEISHU_WEBHOOK_URL=',
      'DATABASE_URL=',
      'OUTPUT_PATH=',
      'ROOT_TERMS_PATH=',
      'SCORING_PATH='
    ].join('\n') + '\n',
    'utf8'
  );
}
