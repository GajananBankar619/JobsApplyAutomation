// ABOUTME: Playwright page object for Indeed India job search via URL.
// ABOUTME: Uses URL-based search to avoid form interaction anti-bot detection.

import { type Page } from 'playwright';
import { INDEED_SELECTORS } from './selectors.js';

function randomDelay(baseMs: number, jitterMs: number): Promise<void> {
  const ms = baseMs + Math.random() * jitterMs;
  return new Promise(resolve => setTimeout(resolve, ms));
}

export class IndeedSearchPage {
  constructor(private page: Page) {}

  async searchByUrl(params: {
    keywords: string;
    location?: string;
    jobAge?: number;
    start?: number;
  }): Promise<void> {
    const queryParts: string[] = [];
    queryParts.push(`q=${encodeURIComponent(params.keywords)}`);
    if (params.location) {
      queryParts.push(`l=${encodeURIComponent(params.location)}`);
    }
    if (params.jobAge !== undefined) {
      queryParts.push(`fromage=${params.jobAge}`);
    }
    if (params.start !== undefined && params.start > 0) {
      queryParts.push(`start=${params.start}`);
    }

    const url = `https://in.indeed.com/jobs?${queryParts.join('&')}`;
    await this.page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });

    const cardSelector = INDEED_SELECTORS.listing.jobCards;
    for (let tick = 0; tick < 15; tick++) {
      await randomDelay(2000, 500);
      const count = await this.page.locator(cardSelector).count();
      if (count > 0) break;
    }

    await randomDelay(1000, 500);
  }
}
