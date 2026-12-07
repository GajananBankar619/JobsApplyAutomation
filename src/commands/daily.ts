// ABOUTME: Runs the full daily job application pipeline in one command.
// ABOUTME: Scrape -> Match -> Auto-apply -> Manual-apply -> Email-apply.

import { loadConfig } from '../config/configLoader.js';
import { logger } from '../utils/logger.js';
import { scrapeNaukri } from './scrape.js';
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
  dryRun?: boolean;
}

const DEFAULT_SEARCHES = [
  { keywords: 'playwright test automation', location: undefined },
  { keywords: 'playwright SDET', location: 'Pune' },
  { keywords: 'SDET automation engineer', location: undefined },
  { keywords: 'senior QA automation playwright', location: undefined },
];

export async function runDaily(options: DailyOptions): Promise<void> {
  const config = await loadConfig();
  const minScore = options.minScore ?? 50;
  const maxApply = options.maxApply ?? 15;
  const dryRun = options.dryRun ?? false;

  const searches = options.keywords && options.keywords.length > 0
    ? options.keywords.map(k => ({
        keywords: k,
        location: options.locations?.[0],
      }))
    : DEFAULT_SEARCHES;

  logger.info('=== DAILY JOB APPLICATION PIPELINE ===\n');

  // Step 1: Scrape fresh jobs
  logger.info('[STEP 1/5] Scraping fresh jobs (last 24 hours)...\n');
  let totalNew = 0;
  for (const search of searches) {
    try {
      await scrapeNaukri({
        keywords: search.keywords,
        location: search.location,
        pages: 3,
        recent: true,
      });
    } catch (err) {
      logger.warn(`Search "${search.keywords}" failed: ${err instanceof Error ? err.message : err}`);
    }
  }

  // Step 2: Match and score
  logger.info('\n[STEP 2/5] Scoring jobs against your profile...\n');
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

  logger.success('\n=== DAILY PIPELINE COMPLETE ===');
  logger.info('Run "track stats" to see your updated numbers.');
}
