// ABOUTME: Rate limiting utilities for pacing browser automation actions.
// ABOUTME: Adds random jitter to base delays so request timing looks human.

export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class RateLimiter {
  constructor(
    private baseDelayMs: number,
    private jitterMs: number,
  ) {}

  async wait(): Promise<void> {
    const total = this.baseDelayMs + Math.random() * this.jitterMs;
    await delay(total);
  }
}
