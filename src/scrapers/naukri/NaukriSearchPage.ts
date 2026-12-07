// ABOUTME: Playwright page object for the Naukri.com job search page.
// ABOUTME: Handles keyword entry, location filtering, and experience selection.

import { type Page } from 'playwright';
import { NAUKRI_SELECTORS } from './selectors.js';

const NAUKRI_URL = 'https://www.naukri.com/';

function randomDelay(baseMs: number, jitterMs: number): Promise<void> {
  const delay = baseMs + Math.random() * jitterMs;
  return new Promise(resolve => setTimeout(resolve, delay));
}

export class NaukriSearchPage {
  constructor(private page: Page) {}

  async navigate(): Promise<void> {
    await this.page.goto(NAUKRI_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await randomDelay(1000, 500);
  }

  async searchJobs(params: {
    keywords: string;
    location?: string;
    experienceMin?: number;
    experienceMax?: number;
  }): Promise<void> {
    const selectors = NAUKRI_SELECTORS.search;

    const keywordInput = await this.page.waitForSelector(selectors.keywordInput, { timeout: 10000 });
    if (keywordInput) {
      await keywordInput.click({ clickCount: 3 });
      await randomDelay(200, 100);
      await keywordInput.fill(params.keywords);
      await randomDelay(500, 300);
    }

    if (params.location) {
      const locationInput = await this.page.waitForSelector(selectors.locationInput, { timeout: 5000 }).catch(() => null);
      if (locationInput) {
        await locationInput.click({ clickCount: 3 });
        await randomDelay(200, 100);
        await locationInput.fill(params.location);
        await randomDelay(800, 400);
        await this.page.keyboard.press('Enter');
        await randomDelay(300, 200);
      }
    }

    if (params.experienceMin !== undefined) {
      const expDropdown = await this.page.waitForSelector(selectors.experienceDropdown, { timeout: 5000 }).catch(() => null);
      if (expDropdown) {
        await expDropdown.click();
        await randomDelay(500, 300);
        const optionSelector = NAUKRI_SELECTORS.search.experienceOption(params.experienceMin);
        const option = await this.page.waitForSelector(optionSelector, { timeout: 3000 }).catch(() => null);
        if (option) {
          await option.click();
          await randomDelay(300, 200);
        }
      }
    }

    const searchButton = await this.page.waitForSelector(selectors.searchButton, { timeout: 5000 }).catch(() => null);
    if (searchButton) {
      await searchButton.click();
    } else {
      await this.page.keyboard.press('Enter');
    }

    await this.waitForResults();
  }

  async waitForResults(): Promise<void> {
    await this.page.waitForLoadState('domcontentloaded', { timeout: 15000 });
    await this.page.waitForSelector(NAUKRI_SELECTORS.listing.jobCards, { timeout: 15000 }).catch(() => null);
    await randomDelay(1000, 500);
  }

  async searchByUrl(params: {
    keywords: string;
    location?: string;
    experienceMin?: number;
    experienceMax?: number;
    jobAge?: number;
  }): Promise<void> {
    const keywords = params.keywords.replace(/\s+/g, '-').toLowerCase();
    let url = `https://www.naukri.com/${keywords}-jobs`;

    const queryParams: string[] = [];
    if (params.location) {
      url = `https://www.naukri.com/${keywords}-jobs-in-${params.location.toLowerCase().replace(/\s+/g, '-')}`;
    }
    if (params.experienceMin !== undefined) {
      queryParams.push(`experience=${params.experienceMin}`);
    }
    if (params.jobAge !== undefined) {
      queryParams.push(`jobAge=${params.jobAge}`);
    }
    if (queryParams.length > 0) {
      url += '?' + queryParams.join('&');
    }

    await this.page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });

    // Naukri SPA needs time to render job cards after DOM loads
    const cardSelector = NAUKRI_SELECTORS.listing.jobCards;
    for (let tick = 0; tick < 15; tick++) {
      await randomDelay(2000, 500);
      const count = await this.page.locator(cardSelector).count();
      if (count > 0) break;
    }

    await randomDelay(1000, 500);
  }
}
