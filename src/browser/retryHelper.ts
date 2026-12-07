// ABOUTME: Retry wrapper for Playwright actions with exponential backoff.
// ABOUTME: Handles TimeoutError, detached elements, and selector-not-found errors.

export interface RetryOptions {
  maxRetries?: number;
  backoffMs?: number;
  backoffMultiplier?: number;
  retryOn?: (error: Error) => boolean;
}

function isRetryableError(error: Error): boolean {
  const message = error.message.toLowerCase();
  return (
    error.name === 'TimeoutError' ||
    message.includes('timeout') ||
    message.includes('not found') ||
    message.includes('detached') ||
    message.includes('target closed') ||
    message.includes('navigation interrupted')
  );
}

export async function retryAction<T>(
  action: () => Promise<T>,
  options?: RetryOptions,
): Promise<T> {
  const maxRetries = options?.maxRetries ?? 3;
  const backoffMs = options?.backoffMs ?? 1000;
  const backoffMultiplier = options?.backoffMultiplier ?? 2;
  const shouldRetry = options?.retryOn ?? isRetryableError;

  let lastError: Error | undefined;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await action();
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));

      if (attempt >= maxRetries || !shouldRetry(lastError)) {
        throw lastError;
      }

      const delay = backoffMs * Math.pow(backoffMultiplier, attempt);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }

  throw lastError;
}
