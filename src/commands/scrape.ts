// ABOUTME: Scrape command handler for fetching job listings from Naukri and Indeed.
// ABOUTME: Launches browser, searches with filters, extracts jobs, and saves to tracker.

import { loadConfig } from '../config/configLoader.js';
import { logger } from '../utils/logger.js';
import { browserManager } from '../browser/browserManager.js';
import { NaukriSearchPage } from '../scrapers/naukri/NaukriSearchPage.js';
import { NaukriJobListPage } from '../scrapers/naukri/NaukriJobListPage.js';
import { IndeedSearchPage } from '../scrapers/indeed/IndeedSearchPage.js';
import { IndeedJobListPage } from '../scrapers/indeed/IndeedJobListPage.js';
import { LinkedInSearchPage } from '../scrapers/linkedin/LinkedInSearchPage.js';
import { LinkedInJobListPage } from '../scrapers/linkedin/LinkedInJobListPage.js';
import { ApplicationStore } from '../tracker/store.js';
import { ApplicationStatus } from '../tracker/types.js';
import { resolveFromRoot } from '../utils/fileHelpers.js';

interface ScrapeOptions {
  keywords: string;
  location?: string;
  expMin?: number;
  expMax?: number;
  pages?: number;
  recent?: boolean;
}

export async function scrapeNaukri(options: ScrapeOptions): Promise<void> {
  const config = await loadConfig();
  const maxPages = options.pages ?? config.scraping.maxPagesPerSearch;

  const recentLabel = options.recent ? ' (last 24 hours)' : '';
  logger.info(`Searching Naukri for: "${options.keywords}"${options.location ? ` in ${options.location}` : ''}${recentLabel}`);

  const store = new ApplicationStore(resolveFromRoot(config.paths.applicationsDb));
  await store.load();

  const sessionPath = resolveFromRoot(config.paths.sessionsDir, 'naukri.json');

  try {
    await browserManager.launch({
      headless: config.scraping.headless,
      sessionPath,
    });

    const page = await browserManager.newPage();
    const searchPage = new NaukriSearchPage(page);

    await searchPage.searchByUrl({
      keywords: options.keywords,
      location: options.location,
      experienceMin: options.expMin,
      experienceMax: options.expMax,
      jobAge: options.recent ? 1 : undefined,
    });

    const listPage = new NaukriJobListPage(page);
    const jobs = await listPage.scrapeAllPages(maxPages);

    let newCount = 0;
    let dupeCount = 0;

    for (const job of jobs) {
      const alreadyExists = await store.exists(job.naukriJobId);
      if (alreadyExists) {
        dupeCount++;
        continue;
      }

      await store.add({
        jobId: job.naukriJobId,
        source: 'naukri',
        url: job.url,
        title: job.title,
        company: job.company,
        location: job.location,
        salary: job.salary,
        experience: job.experience,
        description: job.description,
        status: ApplicationStatus.SCRAPED,
        matchScore: 0,
        matchedSkills: [],
        missingSkills: [],
        notes: '',
      });
      newCount++;
    }

    await store.save();

    logger.success(`Found ${jobs.length} jobs across ${maxPages} page(s). ${newCount} new, ${dupeCount} duplicates.`);
  } finally {
    await browserManager.close();
  }
}

export async function scrapeIndeed(options: ScrapeOptions): Promise<void> {
  const config = await loadConfig();
  const maxPages = options.pages ?? config.scraping.maxPagesPerSearch;

  const recentLabel = options.recent ? ' (last 24 hours)' : '';
  logger.info(`Searching Indeed for: "${options.keywords}"${options.location ? ` in ${options.location}` : ''}${recentLabel}`);

  const store = new ApplicationStore(resolveFromRoot(config.paths.applicationsDb));
  await store.load();

  try {
    await browserManager.launch({ headless: config.scraping.headless });

    const page = await browserManager.newPage();
    const searchPage = new IndeedSearchPage(page);

    await searchPage.searchByUrl({
      keywords: options.keywords,
      location: options.location,
      jobAge: options.recent ? 1 : undefined,
    });

    const listPage = new IndeedJobListPage(page);
    const jobs = await listPage.scrapeAllPages(maxPages);

    let newCount = 0;
    let dupeCount = 0;

    for (const job of jobs) {
      const alreadyExists = await store.exists(job.indeedJobId);
      if (alreadyExists) {
        dupeCount++;
        continue;
      }

      await store.add({
        jobId: job.indeedJobId,
        source: 'indeed',
        url: job.url,
        title: job.title,
        company: job.company,
        location: job.location,
        salary: job.salary,
        experience: '',
        description: job.description,
        status: ApplicationStatus.SCRAPED,
        matchScore: 0,
        matchedSkills: [],
        missingSkills: [],
        notes: '',
      });
      newCount++;
    }

    await store.save();

    logger.success(`Found ${jobs.length} jobs across ${maxPages} page(s). ${newCount} new, ${dupeCount} duplicates.`);
  } finally {
    await browserManager.close();
  }
}

export async function scrapeLinkedIn(options: ScrapeOptions): Promise<void> {
  const config = await loadConfig();
  const maxPages = options.pages ?? 2;
  const recentLabel = options.recent ? ' (last 24 hours)' : '';
  logger.info(`Searching LinkedIn for: "${options.keywords}"${options.location ? ` in ${options.location}` : ''}${recentLabel}`);

  const store = new ApplicationStore(resolveFromRoot(config.paths.applicationsDb));
  await store.load();

  try {
    await browserManager.launch({ headless: config.scraping.headless });
    const page = await browserManager.newPage();
    const searchPage = new LinkedInSearchPage(page);
    await searchPage.searchByUrl({
      keywords: options.keywords,
      location: options.location ?? 'India',
      jobAge: options.recent ? 86400 : undefined,
    });

    const listPage = new LinkedInJobListPage(page);
    const jobs = await listPage.scrapeAllPages(maxPages);
    let newCount = 0;
    let dupeCount = 0;

    for (const job of jobs) {
      if (await store.exists(job.linkedinJobId)) { dupeCount++; continue; }
      await store.add({
        jobId: job.linkedinJobId, source: 'linkedin', url: job.url,
        title: job.title, company: job.company, location: job.location,
        salary: '', experience: '', description: '',
        status: ApplicationStatus.SCRAPED, matchScore: 0,
        matchedSkills: [], missingSkills: [], notes: '',
      });
      newCount++;
    }

    await store.save();
    logger.success(`Found ${jobs.length} jobs across ${maxPages} page(s). ${newCount} new, ${dupeCount} duplicates.`);
  } finally {
    await browserManager.close();
  }
}
