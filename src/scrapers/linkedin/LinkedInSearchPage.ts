// ABOUTME: Playwright page object for LinkedIn job search via URL.
// ABOUTME: Handles keyword, location, and date filtering without form interaction.

import { type Page } from 'playwright';
import { LINKEDIN_SELECTORS } from './selectors.js';

export class LinkedInSearchPage {
  constructor(private page: Page) {}

  async searchByUrl(params: {
    keywords: string;
    location?: string;
    jobAge?: number;
    start?: number;
  }): Promise<void> {
    const q = encodeURIComponent(params.keywords);
    const loc = encodeURIComponent(params.location ?? 'India');
    const age = params.jobAge ?? 86400;
    const start = params.start ?? 0;

    const url = `https://www.linkedin.com/jobs/search/?keywords=${q}&location=${loc}&f_TPR=r${age}&start=${start}`;

    await this.page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });

    const cardSelector = LINKEDIN_SELECTORS.listing.jobCards;
    for (let tick = 0; tick < 15; tick++) {
      await new Promise(r => setTimeout(r, 2000 + Math.random() * 500));
      const count = await this.page.locator(cardSelector).count();
      if (count > 0) break;
    }

    await new Promise(r => setTimeout(r, 1000 + Math.random() * 1000));
  }
}
