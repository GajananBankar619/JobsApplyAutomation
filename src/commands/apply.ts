// ABOUTME: CLI command handler for auto-applying to matched Naukri jobs.
// ABOUTME: Loads matched jobs from tracker, applies in score order with dry-run safety.

import { loadConfig } from '../config/configLoader.js';
import { logger } from '../utils/logger.js';
import { RateLimiter } from '../utils/rateLimit.js';
import { resolveFromRoot } from '../utils/fileHelpers.js';
import { browserManager } from '../browser/browserManager.js';
import { SessionManager } from '../browser/sessionManager.js';
import { ApplicationStore } from '../tracker/store.js';
import { ApplicationStatus } from '../tracker/types.js';
import { NaukriApplyFlow } from '../scrapers/naukri/NaukriApplyFlow.js';
import { pickResumeForJob } from '../utils/resumePicker.js';

export interface ApplyCommandOptions {
  dryRun?: boolean;
  max?: number;
  jobId?: string;
  minScore?: number;
  tailorResume?: boolean;
}

export async function applyToJobs(options: ApplyCommandOptions): Promise<void> {
  const config = await loadConfig();
  const dryRun = options.dryRun ?? config.apply.dryRunDefault;
  const maxApps = options.max ?? config.apply.maxApplicationsPerSession;
  const minScore = options.minScore ?? config.matching.minScoreToApply;

  const store = new ApplicationStore(resolveFromRoot(config.paths.applicationsDb));
  await store.load();

  let candidates;
  if (options.jobId) {
    const record = await store.findByJobId(options.jobId);
    if (!record) {
      logger.error(`Job ID "${options.jobId}" not found in tracker.`);
      return;
    }
    candidates = [record];
  } else {
    const matched = await store.findByStatus(ApplicationStatus.MATCHED);
    candidates = matched
      .filter(r => r.source === 'naukri' && r.matchScore >= minScore)
      .sort((a, b) => b.matchScore - a.matchScore)
      .slice(0, maxApps);
  }

  if (candidates.length === 0) {
    logger.warn('No jobs to apply to. Run "scrape" and "match" first.');
    return;
  }

  logger.info(`Found ${candidates.length} job(s) to apply to (min score: ${minScore}).`);
  if (dryRun) {
    logger.info('[DRY RUN] No applications will be submitted.');
  }

  const sessionsDir = resolveFromRoot(config.paths.sessionsDir);
  const sessionManager = new SessionManager(sessionsDir);
  const sessionData = await sessionManager.loadNaukriSession();

  if (!sessionData) {
    logger.error('No saved Naukri session. Run "auth login" first.');
    return;
  }

  const sessionPath = sessionManager.getSessionPath('naukri');

  if (dryRun) {
    logger.info('[DRY RUN] Skipping session validation.');
    for (const job of candidates) {
      logger.info(`  Would apply: ${job.title} at ${job.company} (score: ${job.matchScore})`);
      logger.info(`    URL: ${job.url}`);
    }
    logger.success(`[DRY RUN] ${candidates.length} job(s) would be applied to.`);
    return;
  }

  const context = await browserManager.launch({ headless: config.scraping.headless, sessionPath });

  // Quick session check: navigate and wait for page to have enough content
  const checkPage = await context.newPage();
  try {
    await checkPage.goto('https://www.naukri.com', { waitUntil: 'domcontentloaded', timeout: 20000 });
    for (let i = 0; i < 8; i++) {
      await new Promise(r => setTimeout(r, 2000));
      const bodyLen = await checkPage.locator('body').evaluate(el => (el as HTMLElement).innerText?.length ?? 0);
      if (bodyLen > 200) break;
    }
    const isLoggedIn = await checkPage.locator('a[href*="mnjuser"], .nI-gNb-drawer__icon, [class*="user-icon"]')
      .first().isVisible({ timeout: 3000 }).catch(() => false);
    if (!isLoggedIn) {
      logger.error('Naukri session expired. Run "auth login" to refresh.');
      await checkPage.close();
      await browserManager.close();
      return;
    }
  } finally {
    await checkPage.close();
  }

  const page = await browserManager.newPage();
  const applyFlow = new NaukriApplyFlow(page, config.questionnaire.patterns);
  const rateLimiter = new RateLimiter(
    config.apply.delayBetweenApplicationsMs,
    config.apply.delayJitterMs,
  );

  let applied = 0;
  let skipped = 0;
  let failed = 0;

  try {
    for (let i = 0; i < candidates.length; i++) {
      const job = candidates[i];
      const resume = pickResumeForJob(job.title, job.matchedSkills);
      logger.info(`\n[${i + 1}/${candidates.length}] ${job.title} at ${job.company} (score: ${job.matchScore})`);
      logger.info(`  Resume: ${resume.label}`);

      const result = await applyFlow.apply(job.url, job.jobId, {
        dryRun,
        resumePath: resume.path,
        maxApplications: maxApps,
        delayBetweenAppsMs: config.apply.delayBetweenApplicationsMs,
      });

      if (result.skipped) {
        skipped++;
        await store.update(job.id, {
          status: ApplicationStatus.SKIPPED,
          applyFlowType: result.flowType,
          notes: result.skipReason ?? '',
          updatedAt: new Date().toISOString(),
        });
      } else if (result.success) {
        applied++;
        await store.update(job.id, {
          status: dryRun ? ApplicationStatus.MATCHED : ApplicationStatus.APPLIED,
          appliedAt: dryRun ? null : new Date().toISOString(),
          applyFlowType: result.flowType,
          resumeUsed: resume.path,
          updatedAt: new Date().toISOString(),
        });
      } else {
        failed++;
        await store.update(job.id, {
          status: ApplicationStatus.FAILED,
          error: result.error ?? 'Unknown error',
          applyFlowType: result.flowType,
          updatedAt: new Date().toISOString(),
        });
      }

      await store.save();

      if (i < candidates.length - 1) {
        await rateLimiter.wait();
      }
    }
  } finally {
    await browserManager.close();
  }

  logger.info('\n--- Apply Summary ---');
  logger.success(`Applied: ${applied}`);
  if (skipped > 0) logger.warn(`Skipped: ${skipped}`);
  if (failed > 0) logger.error(`Failed: ${failed}`);
  if (dryRun) logger.info('(Dry run — nothing was actually submitted.)');
}
