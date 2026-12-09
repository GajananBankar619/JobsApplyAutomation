// ABOUTME: Stealth settings to make Playwright browsers look like real user sessions.
// ABOUTME: Applies user-agent rotation, viewport randomization, and webdriver flag overrides.

import type { BrowserContext } from 'playwright';

// Pinned to a single UA so session cookies stay valid across launches.
// Rotating UAs causes LinkedIn to treat each run as a new device.
const PINNED_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export function getRandomUserAgent(): string {
  return PINNED_USER_AGENT;
}

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export function getStealthViewport(): { width: number; height: number } | null {
  // Return null to use --start-maximized (matches user's screen size)
  return null;
}

export async function applyStealthSettings(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => false });

    Object.defineProperty(navigator, 'plugins', {
      get: () => [1, 2, 3, 4, 5],
    });

    Object.defineProperty(navigator, 'languages', {
      get: () => ['en-IN', 'en-US', 'en'],
    });

    (window as unknown as Record<string, unknown>).chrome = { runtime: {} };
  });
}
