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

    const jobs = await this.page.evaluate((selectors) => {
      const cards = document.querySelectorAll(selectors.jobCards);
      const results: Array<{
        title: string; company: string; location: string; experience: string;
        salary: string; postedDate: string; description: string; url: string;
        keySkills: string[];
      }> = [];

      for (const card of cards) {
        const linkEl = card.querySelector(selectors.jobLink) as HTMLAnchorElement | null;
        const url = linkEl?.href ?? '';
        if (!url) continue;

        const getText = (sel: string) => {
          const el = card.querySelector(sel);
          return el?.textContent?.trim() ?? '';
        };

        const skillEls = card.querySelectorAll(selectors.keySkills);
        const keySkills: string[] = [];
        for (const el of skillEls) {
          const text = el.textContent?.trim();
          if (text) keySkills.push(text);
        }

        results.push({
          title: getText(selectors.jobTitle),
          company: getText(selectors.companyName),
          location: getText(selectors.location),
          experience: getText(selectors.experience),
          salary: getText(selectors.salary),
          postedDate: getText(selectors.postedDate),
          description: getText(selectors.jobDescription),
          url,
          keySkills,
        });
      }
      return results;
    }, {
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
      await this.page.waitForSelector(NAUKRI_SELECTORS.listing.jobCards, { timeout: 15000 }).catch(() => null);
      await randomDelay(2000, 1000);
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
