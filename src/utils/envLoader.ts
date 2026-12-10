// ABOUTME: Loads environment variables from the project-root .env file.
// ABOUTME: Falls back to process.env when a key is missing from the file.

import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { getProjectRoot } from './fileHelpers.js';

let cachedEnv: Record<string, string> | null = null;

export function loadEnv(): Record<string, string> {
  if (cachedEnv) return cachedEnv;

  const envPath = path.join(getProjectRoot(), '.env');
  if (!existsSync(envPath)) {
    cachedEnv = {};
    return cachedEnv;
  }

  const content = readFileSync(envPath, 'utf-8');
  const vars: Record<string, string> = {};
  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
    vars[key] = val;
  }
  cachedEnv = vars;
  return cachedEnv;
}

export function env(key: string): string {
  const fileVars = loadEnv();
  return fileVars[key] || process.env[key] || '';
}
