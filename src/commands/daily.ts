// ABOUTME: Runs the full daily job application pipeline in one command.
// ABOUTME: Scrape -> Match -> Auto-apply -> Manual-apply -> Email-apply.

import { loadConfig } from '../config/configLoader.js';
import { logger } from '../utils/logger.js';
import { scrapeNaukri, scrapeIndeed, scrapeLinkedIn } from './scrape.js';
import { linkedinApply } from './linkedin-apply.js';
import { matchJobs } from './match.js';
import { applyToJobs } from './apply.js';
import { manualApply } from './manual-apply.js';
import { emailApply } from './email-apply.js';

export interface DailyOptions {
  keywords?: string[];
  locations?: string[];
  minScore?: number;
  maxApply?: number;
  skipManual?: boolean;
  skipEmail?: boolean;
  skipLinkedin?: boolean;
  dryRun?: boolean;
}

const DEFAULT_NAUKRI_SEARCHES = [
  // Playwright focus
  { keywords: 'playwright test automation', location: undefined },
  { keywords: 'playwright SDET', location: 'Pune' },
  { keywords: 'senior QA automation playwright', location: undefined },
  // Selenium + Java focus
  { keywords: 'selenium java automation tester', location: undefined },
  { keywords: 'selenium TestNG automation engineer', location: undefined },
  // API focus
  { keywords: 'API automation testing REST Assured', location: undefined },
  { keywords: 'API tester postman REST Assured', location: undefined },
  // General SDET
  { keywords: 'SDET automation engineer', location: undefined },
];

const DEFAULT_LINKEDIN_SEARCHES = [
  { keywords: 'playwright test automation', location: 'India' },
  { keywords: 'SDET playwright typescript', location: 'India' },
  { keywords: 'selenium java automation engineer', location: 'India' },
  { keywords: 'API automation REST Assured', location: 'India' },
];

const DEFAULT_INDEED_SEARCHES = [
  // Playwright focus
  { keywords: 'playwright test automation', location: undefined },
  { keywords: 'SDET playwright', location: 'Pune' },
  // Selenium + Java focus
  { keywords: 'selenium java automation tester', location: undefined },
  // API focus
  { keywords: 'API automation REST Assured', location: undefined },
  // General
  { keywords: 'senior QA automation engineer', location: undefined },
];

export async function runDaily(options: DailyOptions): Promise<void> {
  const config = await loadConfig();
  const minScore = options.minScore ?? 50;
  const maxApply = options.maxApply ?? 25;
  const dryRun = options.dryRun ?? false;

  const naukriSearches = options.keywords && options.keywords.length > 0
    ? options.keywords.map(k => ({ keywords: k, location: options.locations?.[0] }))
    : DEFAULT_NAUKRI_SEARCHES;

  const indeedSearches = options.keywords && options.keywords.length > 0
    ? options.keywords.map(k => ({ keywords: k, location: options.locations?.[0] }))
    : DEFAULT_INDEED_SEARCHES;

  logger.info('=== DAILY JOB APPLICATION PIPELINE ===\n');

  // Step 1a: Scrape Naukri
  logger.info('[STEP 1/5] Scraping fresh jobs (last 24 hours)...\n');
  logger.info('--- Naukri ---');
  for (const search of naukriSearches) {
    try {
      await scrapeNaukri({
        keywords: search.keywords,
        location: search.location,
        pages: 3,
        recent: true,
      });
    } catch (err) {
      logger.warn(`Naukri "${search.keywords}" failed: ${err instanceof Error ? err.message : err}`);
    }
  }

  // Step 1b: Scrape Indeed
  logger.info('\n--- Indeed ---');
  for (const search of indeedSearches) {
    try {
      await scrapeIndeed({
        keywords: search.keywords,
        location: search.location,
        pages: 2,
        recent: true,
      });
    } catch (err) {
      logger.warn(`Indeed "${search.keywords}" failed: ${err instanceof Error ? err.message : err}`);
    }
  }

  // Step 1c: Scrape LinkedIn
  if (!options.skipLinkedin) {
    logger.info('\n--- LinkedIn ---');
    const liSearches = DEFAULT_LINKEDIN_SEARCHES;
    for (const search of liSearches) {
      try {
        await scrapeLinkedIn({
          keywords: search.keywords,
          location: search.location,
          pages: 2,
          recent: true,
        });
      } catch (err) {
        logger.warn(`LinkedIn "${search.keywords}" failed: ${err instanceof Error ? err.message : err}`);
      }
    }
  }

  // Step 2: Match and score
  logger.info('\n[STEP 2/7] Scoring jobs against your profile...\n');
  try {
    await matchJobs({ minScore, dryRun: false });
  } catch (err) {
    logger.warn(`Match failed: ${err instanceof Error ? err.message : err}`);
  }

  // Step 3: Auto-apply (direct apply jobs)
  logger.info('\n[STEP 3/5] Auto-applying to direct-apply jobs...\n');
  try {
    if (dryRun) {
      await applyToJobs({ dryRun: true, max: maxApply, minScore });
    } else {
      await applyToJobs({ dryRun: false, max: maxApply, minScore });
    }
  } catch (err) {
    logger.warn(`Auto-apply failed: ${err instanceof Error ? err.message : err}`);
  }

  // Step 4: Manual apply (company site redirects)
  if (!options.skipManual) {
    logger.info('\n[STEP 4/5] Opening company-site jobs for manual apply...\n');
    try {
      await manualApply({ minScore: 70, max: 10, open: !dryRun, export: true });
    } catch (err) {
      logger.warn(`Manual apply failed: ${err instanceof Error ? err.message : err}`);
    }
  } else {
    logger.info('\n[STEP 4/5] Skipped manual apply.\n');
  }

  // Step 5: Email apply
  if (!options.skipEmail) {
    logger.info('\n[STEP 5/5] Finding email-apply jobs and opening Gmail compose...\n');
    try {
      await emailApply({ minScore: 70, max: 10, open: !dryRun });
    } catch (err) {
      logger.warn(`Email apply failed: ${err instanceof Error ? err.message : err}`);
    }
  } else {
    logger.info('\n[STEP 5/5] Skipped email apply.\n');
  }

  // Step 6: LinkedIn apply (try auto, report failures)
  if (!options.skipLinkedin) {
    logger.info('\n[STEP 6/7] LinkedIn apply — trying Easy Apply, reporting rest...\n');
    try {
      await linkedinApply({ minScore: 50, max: 15, dryRun });
    } catch (err) {
      logger.warn(`LinkedIn apply failed: ${err instanceof Error ? err.message : err}`);
    }
  } else {
    logger.info('\n[STEP 6/7] Skipped LinkedIn apply.\n');
  }

  logger.success('\n=== DAILY PIPELINE COMPLETE ===');
  logger.info('Run "track stats" to see your updated numbers.');
}
