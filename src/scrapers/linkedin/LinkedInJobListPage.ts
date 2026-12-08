// ABOUTME: Extracts job listings from LinkedIn search results pages.
// ABOUTME: Handles pagination and deduplication of scraped job data.

import { type Page } from 'playwright';
import { LINKEDIN_SELECTORS } from './selectors.js';

export interface LinkedInScrapedJob {
  title: string;
  company: string;
  location: string;
  postedDate: string;
  url: string;
  linkedinJobId: string;
}

function extractJobId(url: string): string {
  const viewMatch = url.match(/\/view\/(\d+)/);
  if (viewMatch) return viewMatch[1];

  const idMatch = url.match(/currentJobId=(\d+)/);
  if (idMatch) return idMatch[1];

  const trailingMatch = url.match(/(\d{8,})/);
  if (trailingMatch) return trailingMatch[1];

  const hashCode = url.split('').reduce((hash, char) => {
    return ((hash << 5) - hash + char.charCodeAt(0)) | 0;
  }, 0);
  return `li_${Math.abs(hashCode)}`;
}

export class LinkedInJobListPage {
  constructor(private page: Page) {}

  async extractJobs(): Promise<LinkedInScrapedJob[]> {
    const sel = LINKEDIN_SELECTORS.listing;

    const extractScript = `
      (s) => {
        const cards = document.querySelectorAll(s.jobCards);
        const results = [];
        for (const card of cards) {
          const linkEl = card.querySelector(s.jobLink);
          const url = linkEl ? linkEl.href : '';
          if (!url) continue;
          const gt = (key) => { const el = card.querySelector(s[key]); return el ? el.textContent.trim() : ''; };
          const timeEl = card.querySelector('time');
          const posted = timeEl ? (timeEl.getAttribute('datetime') || timeEl.textContent.trim()) : gt('postedDate');
          results.push({
            title: gt('jobTitle'),
            company: gt('companyName'),
            location: gt('location'),
            postedDate: posted,
            url: url,
          });
        }
        return results;
      }
    `;

    const jobs: Array<{
      title: string; company: string; location: string;
      postedDate: string; url: string;
    }> = await this.page.evaluate(eval(extractScript), {
      jobCards: sel.jobCards,
      jobTitle: sel.jobTitle,
      companyName: sel.companyName,
      location: sel.location,
      postedDate: sel.postedDate,
      jobLink: sel.jobLink,
    });

    return jobs.map(job => ({
      ...job,
      linkedinJobId: extractJobId(job.url),
    }));
  }

  async hasNextPage(): Promise<boolean> {
    const nextBtn = await this.page.$(LINKEDIN_SELECTORS.listing.pagination.nextButton);
    if (!nextBtn) return false;
    const disabled = await nextBtn.getAttribute('disabled');
    return !disabled;
  }

  async goToNextPage(): Promise<void> {
    // LinkedIn public search uses "See more jobs" button for pagination
    const showMoreBtn = await this.page.$('button.infinite-scroller__show-more-button, button[aria-label="See more jobs"]');
    if (showMoreBtn && await showMoreBtn.isVisible().catch(() => false)) {
      await showMoreBtn.scrollIntoViewIfNeeded();
      await new Promise(r => setTimeout(r, 500));
      await showMoreBtn.click();
    } else {
      // Scroll to bottom to trigger lazy load
      await this.page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    }

    const cardSelector = LINKEDIN_SELECTORS.listing.jobCards;
    for (let tick = 0; tick < 10; tick++) {
      await new Promise(r => setTimeout(r, 2000 + Math.random() * 500));
      const count = await this.page.locator(cardSelector).count();
      if (count > 0) break;
    }
    await new Promise(r => setTimeout(r, 1500 + Math.random() * 1000));
  }

  async scrapeAllPages(maxPages: number): Promise<LinkedInScrapedJob[]> {
    const allJobs: LinkedInScrapedJob[] = [];
    const seenIds = new Set<string>();

    for (let page = 1; page <= maxPages; page++) {
      const jobs = await this.extractJobs();
      let newOnPage = 0;
      for (const job of jobs) {
        if (!seenIds.has(job.linkedinJobId)) {
          seenIds.add(job.linkedinJobId);
          allJobs.push(job);
          newOnPage++;
        }
      }

      if (newOnPage === 0) break;

      if (page < maxPages) {
        await this.goToNextPage();
      }
    }

    return allJobs;
  }
}
