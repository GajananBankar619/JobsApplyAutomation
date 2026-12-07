// ABOUTME: File system helpers for safe JSON persistence and path resolution.
// ABOUTME: Atomic writes prevent data corruption if the process crashes mid-write.

import { readFile, writeFile, rename, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

let cachedRoot: string | null = null;

export function getProjectRoot(): string {
  if (cachedRoot) return cachedRoot;
  let dir = path.dirname(fileURLToPath(import.meta.url));
  while (dir !== path.parse(dir).root) {
    if (existsSync(path.join(dir, "package.json"))) {
      cachedRoot = dir;
      return dir;
    }
    dir = path.dirname(dir);
  }
  cachedRoot = process.cwd();
  return cachedRoot;
}

export function resolveFromRoot(...segments: string[]): string {
  return path.join(getProjectRoot(), ...segments);
}

export async function ensureDir(dirPath: string): Promise<void> {
  await mkdir(dirPath, { recursive: true });
}

export async function readJsonFile<T>(filePath: string): Promise<T | null> {
  if (!existsSync(filePath)) return null;
  const raw = await readFile(filePath, "utf-8");
  return JSON.parse(raw) as T;
}

export async function writeJsonFile(
  filePath: string,
  data: unknown,
): Promise<void> {
  await ensureDir(path.dirname(filePath));
  const tmpPath = filePath + ".tmp";
  await writeFile(tmpPath, JSON.stringify(data, null, 2), "utf-8");
  await rename(tmpPath, filePath);
}
