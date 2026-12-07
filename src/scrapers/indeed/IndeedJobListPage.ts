// ABOUTME: Extracts job listings from Indeed India search results pages.
// ABOUTME: Handles pagination via URL offset and deduplication of scraped jobs.

import { type Page } from 'playwright';
import { INDEED_SELECTORS } from './selectors.js';

export interface IndeedScrapedJob {
  title: string;
  company: string;
  location: string;
  salary: string;
  postedDate: string;
  description: string;
  url: string;
  indeedJobId: string;
}

function randomDelay(baseMs: number, jitterMs: number): Promise<void> {
  const ms = baseMs + Math.random() * jitterMs;
  return new Promise(resolve => setTimeout(resolve, ms));
}

function extractJobId(url: string, dataJk?: string): string {
  if (dataJk) return dataJk;
  const jkMatch = url.match(/[?&]jk=([a-f0-9]+)/i);
  if (jkMatch) return jkMatch[1];
  const clkMatch = url.match(/\/clk\?jk=([a-f0-9]+)/i);
  if (clkMatch) return clkMatch[1];
  const hashCode = url.split('').reduce((hash, char) => {
    return ((hash << 5) - hash + char.charCodeAt(0)) | 0;
  }, 0);
  return `indeed_${Math.abs(hashCode)}`;
}

export class IndeedJobListPage {
  constructor(private page: Page) {}

  async extractJobs(): Promise<IndeedScrapedJob[]> {
    const sel = INDEED_SELECTORS.listing;

    const extractScript = `
      (s) => {
        const cards = document.querySelectorAll(s.jobCards);
        const results = [];
        for (const card of cards) {
          var linkEl = card.querySelector(s.jobLink);
          var url = linkEl ? linkEl.href : '';
          var dataJk = '';
          var jkEl = card.querySelector(s.jobIdAttr) || card.closest(s.jobIdAttr);
          if (jkEl) { dataJk = jkEl.getAttribute('data-jk') || ''; }
          if (!jkEl && linkEl) { dataJk = linkEl.getAttribute('data-jk') || ''; }
          if (!url && !dataJk) continue;
          if (dataJk && !url) { url = 'https://in.indeed.com/viewjob?jk=' + dataJk; }
          var gt = function(key) { var el = card.querySelector(s[key]); return el ? el.textContent.trim() : ''; };
          results.push({
            title: gt('jobTitle'), company: gt('companyName'), location: gt('location'),
            salary: gt('salary'), postedDate: gt('postedDate'),
            description: gt('jobDescription'), url: url, dataJk: dataJk,
          });
        }
        return results;
      }
    `;

    const jobs: Array<{
      title: string; company: string; location: string; salary: string;
      postedDate: string; description: string; url: string; dataJk: string;
    }> = await this.page.evaluate(eval(extractScript), {
      jobCards: sel.jobCards,
      jobTitle: sel.jobTitle,
      companyName: sel.companyName,
      location: sel.location,
      salary: sel.salary,
      postedDate: sel.postedDate,
      jobDescription: sel.jobDescription,
      jobLink: sel.jobLink,
      jobIdAttr: `[${sel.jobIdAttr}]`,
    });

    return jobs.map(job => ({
      title: job.title,
      company: job.company,
      location: job.location,
      salary: job.salary,
      postedDate: job.postedDate,
      description: job.description,
      url: job.url.startsWith('http') ? job.url : `https://in.indeed.com${job.url}`,
      indeedJobId: extractJobId(job.url, job.dataJk),
    }));
  }

  async hasNextPage(): Promise<boolean> {
    const nextBtn = await this.page.$(INDEED_SELECTORS.listing.pagination.nextButton);
    if (!nextBtn) return false;
    const ariaDisabled = await nextBtn.getAttribute('aria-disabled');
    return ariaDisabled !== 'true';
  }

  async goToNextPage(): Promise<void> {
    const nextBtn = await this.page.$(INDEED_SELECTORS.listing.pagination.nextButton);
    if (nextBtn) {
      await nextBtn.scrollIntoViewIfNeeded();
      await randomDelay(500, 300);
      await nextBtn.click();
      await this.page.waitForLoadState('domcontentloaded', { timeout: 15000 });
      const cardSel = INDEED_SELECTORS.listing.jobCards;
      for (let tick = 0; tick < 10; tick++) {
        await randomDelay(2000, 500);
        const count = await this.page.locator(cardSel).count();
        if (count > 0) break;
      }
      await randomDelay(1000, 500);
    }
  }

  async scrapeAllPages(maxPages: number): Promise<IndeedScrapedJob[]> {
    const allJobs: IndeedScrapedJob[] = [];
    const seenIds = new Set<string>();

    for (let page = 1; page <= maxPages; page++) {
      const jobs = await this.extractJobs();
      for (const job of jobs) {
        if (!seenIds.has(job.indeedJobId)) {
          seenIds.add(job.indeedJobId);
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
