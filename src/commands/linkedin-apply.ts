// ABOUTME: LinkedIn apply command — tries Easy Apply on all matched jobs, reports failures.
// ABOUTME: Validates session, selects resume per job type, saves manual-apply list for failures.

import path from 'node:path';
import { writeFile } from 'node:fs/promises';
import { loadConfig } from '../config/configLoader.js';
import { logger } from '../utils/logger.js';
import { resolveFromRoot } from '../utils/fileHelpers.js';
import { browserManager } from '../browser/browserManager.js';
import { SessionManager } from '../browser/sessionManager.js';
import { ApplicationStore } from '../tracker/store.js';
import { ApplicationStatus } from '../tracker/types.js';
import { LinkedInApplyFlow, type LinkedInApplyResult } from '../scrapers/linkedin/LinkedInApplyFlow.js';
import { RateLimiter, delay } from '../utils/rateLimit.js';
import { pickResumeForJob } from '../utils/resumePicker.js';
import { LINKEDIN_SELECTORS } from '../scrapers/linkedin/selectors.js';

export interface LinkedInApplyOptions {
  minScore?: number;
  max?: number;
  dryRun?: boolean;
}

export async function linkedinApply(options: LinkedInApplyOptions): Promise<void> {
  const config = await loadConfig();
  const minScore = options.minScore ?? 50;
  const maxJobs = options.max ?? 15;
  const dryRun = options.dryRun ?? false;

  const store = new ApplicationStore(resolveFromRoot(config.paths.applicationsDb));
  await store.load();

  const allRecords = await store.getAll();
  const candidates = allRecords
    .filter(r =>
      r.source === 'linkedin' &&
      (r.status === ApplicationStatus.MATCHED || r.status === ApplicationStatus.SCRAPED) &&
      r.matchScore >= minScore
    )
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, maxJobs);

  if (candidates.length === 0) {
    logger.warn(`No LinkedIn jobs with score >= ${minScore}% found. Run "scrape linkedin" and "match" first.`);
    return;
  }

  logger.info(`Found ${candidates.length} LinkedIn job(s) to try applying to.`);
  if (dryRun) {
    logger.info('[DRY RUN] No applications will be submitted.');
  }

  const sessionsDir = resolveFromRoot(config.paths.sessionsDir);
  const sessionManager = new SessionManager(sessionsDir);
  const sessionPath = sessionManager.getSessionPath('linkedin');
  const sessionExists = await sessionManager.sessionFileExists('linkedin');

  if (!sessionExists) {
    logger.error('No LinkedIn session found. Run "auth login --site linkedin" first.');
    return;
  }

  const context = await browserManager.launch({ headless: config.scraping.headless, sessionPath });

  // Validate LinkedIn session before starting the apply loop
  if (!dryRun) {
    const checkPage = await context.newPage();
    try {
      await checkPage.goto('https://www.linkedin.com/feed/', { waitUntil: 'domcontentloaded', timeout: 20000 });
      for (let i = 0; i < 8; i++) {
        await delay(2000);
        const bodyLen = await checkPage.locator('body').evaluate(el => (el as HTMLElement).innerText?.length ?? 0);
        if (bodyLen > 200) break;
      }
      const currentUrl = checkPage.url();
      logger.debug(`Session check URL: ${currentUrl}`);

      // If we're on the feed or any non-login page, the session is valid
      const isOnLoginPage = currentUrl.includes('/login') || currentUrl.includes('/checkpoint');
      const isLoggedIn = !isOnLoginPage && (
        await checkPage.locator(LINKEDIN_SELECTORS.login.loggedInIndicator)
          .first().isVisible({ timeout: 5000 }).catch(() => false) ||
        await checkPage.locator('nav, .global-nav').first().isVisible({ timeout: 2000 }).catch(() => false)
      );

      if (!isLoggedIn) {
        logger.error(`LinkedIn session expired (landed on: ${currentUrl}). Run "auth login --site linkedin" to refresh.`);
        await checkPage.close();
        await browserManager.close();
        return;
      }
      logger.success('LinkedIn session valid.');
    } finally {
      await checkPage.close();
    }
  }

  const page = await browserManager.newPage();
  const applyFlow = new LinkedInApplyFlow(page);
  const rateLimiter = new RateLimiter(5000, 3000);

  const applied: LinkedInApplyResult[] = [];
  const failed: LinkedInApplyResult[] = [];

  try {
    for (let i = 0; i < candidates.length; i++) {
      const job = candidates[i];
      const resume = pickResumeForJob(job.title, job.matchedSkills);
      logger.info(`\n[${i + 1}/${candidates.length}] ${job.title} at ${job.company} (score: ${job.matchScore})`);
      logger.info(`  Resume: ${path.basename(resume.path)} (${resume.label})`);

      const result = await applyFlow.apply(job.url, job.jobId, job.title, job.company, dryRun, resume.path);

      if (result.success) {
        applied.push(result);
        if (!dryRun) {
          await store.update(job.id, {
            status: ApplicationStatus.APPLIED,
            appliedAt: new Date().toISOString(),
            applyFlowType: result.flowType,
            resumeUsed: resume.path,
            notes: `LinkedIn ${result.flowType} applied (${resume.label})`,
          });
        }
      } else {
        failed.push(result);
        if (!dryRun && result.failReason !== 'already_applied') {
          await store.update(job.id, {
            status: ApplicationStatus.SKIPPED,
            notes: `LinkedIn: ${result.failReason ?? 'unknown'}`,
          });
        }
      }

      if (i < candidates.length - 1) {
        await rateLimiter.wait();
      }
    }

    await store.save();
  } finally {
    await browserManager.close();
  }

  // Print summary
  logger.info('\n--- LinkedIn Apply Summary ---');
  logger.success(`Applied: ${applied.length} job(s)`);

  if (failed.length > 0) {
    logger.warn(`Could not auto-apply: ${failed.length} job(s)\n`);
    logger.info('Apply manually to these jobs:');

    const manualLines: string[] = [];
    for (let i = 0; i < failed.length; i++) {
      const f = failed[i];
      const reason = f.failReason ?? 'unknown';
      logger.info(`  ${i + 1}. ${f.title} at ${f.company} [${reason}]`);
      logger.info(`     ${f.url}`);
      manualLines.push(
        `${i + 1}. [${reason}] ${f.title}`,
        `   Company:  ${f.company}`,
        `   Apply at: ${f.url}`,
        ``,
      );
    }

    const filePath = resolveFromRoot('data', 'linkedin-manual-apply.txt');
    const header = `LinkedIn Manual Apply — ${new Date().toLocaleDateString()}\nJobs that could not be auto-applied\n\n`;
    await writeFile(filePath, header + manualLines.join('\n'), 'utf-8');
    logger.info(`\nList saved to: ${filePath}`);
  }
}
