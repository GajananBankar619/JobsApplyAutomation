// ABOUTME: Extracts job listings from Naukri.com search results pages.
// ABOUTME: Handles pagination and deduplication of scraped job data.

import { type Page } from 'playwright';
import { NAUKRI_SELECTORS } from './selectors.js';

export interface ScrapedJob {
  title: string;
  company: string;
  location: string;
  experience: string;
  salary: string;
  postedDate: string;
  description: string;
  url: string;
  naukriJobId: string;
  keySkills: string[];
}

function randomDelay(baseMs: number, jitterMs: number): Promise<void> {
  const delay = baseMs + Math.random() * jitterMs;
  return new Promise(resolve => setTimeout(resolve, delay));
}

function extractJobId(url: string): string {
  const match = url.match(/jd\/(\d+)|jobid=(\d+)|\/(\d+)\?/i);
  if (match) return match[1] || match[2] || match[3];

  const pathMatch = url.match(/-(\d{10,})/);
  if (pathMatch) return pathMatch[1];

  const hashCode = url.split('').reduce((hash, char) => {
    return ((hash << 5) - hash + char.charCodeAt(0)) | 0;
  }, 0);
  return `url_${Math.abs(hashCode)}`;
}

function getTextContent(el: Element, selector: string): string {
  const child = el.querySelector(selector);
  return child?.textContent?.trim() ?? '';
}

export class NaukriJobListPage {
  constructor(private page: Page) {}

  async extractJobs(): Promise<ScrapedJob[]> {
    const sel = NAUKRI_SELECTORS.listing;

    const extractScript = `
      (s) => {
        const cards = document.querySelectorAll(s.jobCards);
        const results = [];
        for (const card of cards) {
          const linkEl = card.querySelector(s.jobLink);
          const url = linkEl ? linkEl.href : '';
          if (!url) continue;
          const gt = (key) => { const el = card.querySelector(s[key]); return el ? el.textContent.trim() : ''; };
          const skillEls = card.querySelectorAll(s.keySkills);
          const keySkills = [];
          for (const el of skillEls) { const t = el.textContent ? el.textContent.trim() : ''; if (t) keySkills.push(t); }
          results.push({
            title: gt('jobTitle'), company: gt('companyName'), location: gt('location'),
            experience: gt('experience'), salary: gt('salary'), postedDate: gt('postedDate'),
            description: gt('jobDescription'), url, keySkills,
          });
        }
        return results;
      }
    `;

    const jobs: Array<{
      title: string; company: string; location: string; experience: string;
      salary: string; postedDate: string; description: string; url: string;
      keySkills: string[];
    }> = await this.page.evaluate(eval(extractScript), {
      jobCards: sel.jobCards,
      jobTitle: sel.jobTitle,
      companyName: sel.companyName,
      location: sel.location,
      experience: sel.experience,
      salary: sel.salary,
      postedDate: sel.postedDate,
      jobDescription: sel.jobDescription,
      jobLink: sel.jobLink,
      keySkills: sel.keySkills,
    });

    return jobs.map(job => ({
      ...job,
      naukriJobId: extractJobId(job.url),
    }));
  }

  async hasNextPage(): Promise<boolean> {
    const nextBtn = await this.page.$(NAUKRI_SELECTORS.listing.pagination.nextButton);
    if (!nextBtn) return false;
    const isDisabled = await nextBtn.getAttribute('disabled');
    const classes = await nextBtn.getAttribute('class') ?? '';
    return !isDisabled && !classes.includes('disabled');
  }

  async goToNextPage(): Promise<void> {
    const nextBtn = await this.page.$(NAUKRI_SELECTORS.listing.pagination.nextButton);
    if (nextBtn) {
      await nextBtn.scrollIntoViewIfNeeded();
      await randomDelay(500, 300);
      await nextBtn.click();
      await this.page.waitForLoadState('domcontentloaded', { timeout: 15000 });
      // Wait for SPA to render new job cards
      const cardSel = NAUKRI_SELECTORS.listing.jobCards;
      for (let tick = 0; tick < 10; tick++) {
        await randomDelay(2000, 500);
        const count = await this.page.locator(cardSel).count();
        if (count > 0) break;
      }
      await randomDelay(1000, 500);
    }
  }

  async scrapeAllPages(maxPages: number): Promise<ScrapedJob[]> {
    const allJobs: ScrapedJob[] = [];
    const seenIds = new Set<string>();

    for (let page = 1; page <= maxPages; page++) {
      const jobs = await this.extractJobs();
      for (const job of jobs) {
        if (!seenIds.has(job.naukriJobId)) {
          seenIds.add(job.naukriJobId);
          allJobs.push(job);
        }
      }

      if (page < maxPages && await this.hasNextPage()) {
        await this.goToNextPage();
      } else {
        break;
      }
    }

    return allJobs;
  }
}
