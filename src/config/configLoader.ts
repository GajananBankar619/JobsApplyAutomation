// ABOUTME: Loads and saves the app configuration from data/config.json.
// ABOUTME: Deep-merges user overrides with defaults so partial configs work correctly.

import { readFile, writeFile, rename, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { AppConfig } from "./types.js";
import { DEFAULT_CONFIG } from "./defaults.js";

function getProjectRoot(): string {
  let dir = path.dirname(fileURLToPath(import.meta.url));
  while (dir !== path.parse(dir).root) {
    if (existsSync(path.join(dir, "package.json"))) {
      return dir;
    }
    dir = path.dirname(dir);
  }
  return process.cwd();
}

function deepMerge<T extends Record<string, unknown>>(
  base: T,
  overrides: Record<string, unknown>,
): T {
  const result = { ...base };
  for (const key of Object.keys(overrides)) {
    const baseVal = (base as Record<string, unknown>)[key];
    const overVal = overrides[key];
    if (
      baseVal !== null &&
      overVal !== null &&
      typeof baseVal === "object" &&
      typeof overVal === "object" &&
      !Array.isArray(baseVal) &&
      !Array.isArray(overVal)
    ) {
      (result as Record<string, unknown>)[key] = deepMerge(
        baseVal as Record<string, unknown>,
        overVal as Record<string, unknown>,
      );
    } else {
      (result as Record<string, unknown>)[key] = overVal;
    }
  }
  return result;
}

function defaultConfigPath(): string {
  return path.join(getProjectRoot(), "data", "config.json");
}

export async function loadConfig(configPath?: string): Promise<AppConfig> {
  const filePath = configPath ?? defaultConfigPath();
  if (!existsSync(filePath)) {
    return { ...DEFAULT_CONFIG };
  }
  const raw = await readFile(filePath, "utf-8");
  const overrides = JSON.parse(raw) as Record<string, unknown>;
  return deepMerge(DEFAULT_CONFIG as unknown as Record<string, unknown>, overrides) as unknown as AppConfig;
}

export async function saveConfig(
  config: AppConfig,
  configPath?: string,
): Promise<void> {
  const filePath = configPath ?? defaultConfigPath();
  const dir = path.dirname(filePath);
  await mkdir(dir, { recursive: true });
  const tmpPath = filePath + ".tmp";
  await writeFile(tmpPath, JSON.stringify(config, null, 2), "utf-8");
  await rename(tmpPath, filePath);
}
