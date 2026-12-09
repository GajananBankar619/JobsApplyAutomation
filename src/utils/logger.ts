// ABOUTME: Structured console logger with colored output and log levels.
// ABOUTME: Debug output is gated behind the LOG_LEVEL=debug environment variable.

import chalk from "chalk";

type LogLevel = "debug" | "info" | "warn" | "error" | "success";

function isDebugEnabled(): boolean {
  return process.env.LOG_LEVEL === "debug";
}

function timestamp(): string {
  return new Date().toISOString().slice(11, 19);
}

function log(level: LogLevel, ...args: unknown[]): void {
  if (level === "debug" && !isDebugEnabled()) return;

  const prefixes: Record<LogLevel, string> = {
    debug: chalk.gray(`[${timestamp()}] [DEBUG]`),
    info: chalk.blue(`[${timestamp()}] [INFO]`),
    warn: chalk.yellow(`[${timestamp()}] [WARN]`),
    error: chalk.red(`[${timestamp()}] [ERROR]`),
    success: chalk.green(`[${timestamp()}] [OK]`),
  };

  const stream = level === "error" ? console.error : console.log;
  stream(prefixes[level], ...args);
}

export const logger = {
  debug: (...args: unknown[]) => log("debug", ...args),
  info: (...args: unknown[]) => log("info", ...args),
  warn: (...args: unknown[]) => log("warn", ...args),
  error: (...args: unknown[]) => log("error", ...args),
  success: (...args: unknown[]) => log("success", ...args),
};
