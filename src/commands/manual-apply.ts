// ABOUTME: Handles jobs that require manual application (external redirect / company site).
// ABOUTME: Exports to a separate file and opens job pages in the default browser.

import { loadConfig } from '../config/configLoader.js';
import { logger } from '../utils/logger.js';
import { resolveFromRoot } from '../utils/fileHelpers.js';
import { ApplicationStore } from '../tracker/store.js';
import { ApplicationStatus, type ApplicationRecord } from '../tracker/types.js';
import { browserManager } from '../browser/browserManager.js';
import { NaukriJobDetailPage } from '../scrapers/naukri/NaukriJobDetailPage.js';
import { NAUKRI_SELECTORS } from '../scrapers/naukri/selectors.js';
import { delay } from '../utils/rateLimit.js';
import { writeFile } from 'node:fs/promises';
import { exec } from 'node:child_process';

export interface ManualApplyOptions {
  minScore?: number;
  max?: number;
  open?: boolean;
  export?: boolean;
}

async function detectApplyType(page: import('playwright').Page): Promise<'direct' | 'company_site' | 'unknown'> {
  const directBtn = await page.$(NAUKRI_SELECTORS.apply.directApplyButton);
  if (directBtn && await directBtn.isVisible().catch(() => false)) {
    return 'direct';
  }

  const companyBtn = await page.$(NAUKRI_SELECTORS.apply.companySiteButton);
  if (companyBtn && await companyBtn.isVisible().catch(() => false)) {
    return 'company_site';
  }

  return 'unknown';
}

function openInBrowser(url: string): void {
  exec(`start "" "${url}"`, (err) => {
    if (err) logger.debug(`Failed to open browser: ${err.message}`);
  });
}

export async function manualApply(options: ManualApplyOptions): Promise<void> {
  const config = await loadConfig();
  const minScore = options.minScore ?? 70;
  const maxJobs = options.max ?? 20;
  const shouldOpen = options.open ?? true;
  const shouldExport = options.export ?? true;

  const store = new ApplicationStore(resolveFromRoot(config.paths.applicationsDb));
  await store.load();

  // Get all scraped + matched jobs that haven't been applied to yet
  const allRecords = await store.getAll();
  const candidates = allRecords
    .filter(r =>
      (r.status === ApplicationStatus.SCRAPED ||
       r.status === ApplicationStatus.MATCHED ||
       r.status === ApplicationStatus.SKIPPED) &&
      r.matchScore >= minScore
    )
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, maxJobs);

  if (candidates.length === 0) {
    logger.warn(`No jobs with score >= ${minScore}% found. Run "scrape" and "match" first.`);
    return;
  }

  logger.info(`Checking ${candidates.length} job(s) with score >= ${minScore}% for apply type...`);

  // Launch browser to check each job's apply type
  const sessionPath = resolveFromRoot(config.paths.sessionsDir, 'naukri.json');
  await browserManager.launch({ headless: true, sessionPath });
  const page = await browserManager.newPage();

  const companySiteJobs: ApplicationRecord[] = [];

  try {
    for (const job of candidates) {
      // Skip jobs already applied
      if (job.status === ApplicationStatus.APPLIED) continue;

      try {
        await page.goto(job.url, { waitUntil: 'domcontentloaded', timeout: 20000 });

        // Wait for SPA render
        for (let tick = 0; tick < 8; tick++) {
          await delay(1500);
          const bodyLen = await page.locator('body').evaluate(el => (el as HTMLElement).innerText?.length ?? 0);
          if (bodyLen > 500) break;
        }

        // Check if already applied on Naukri
        const alreadyApplied = await page.locator('body').evaluate(el =>
          (el as HTMLElement).innerText?.includes('Already Applied') || el.querySelector('[class*="already"]') !== null
        );

        if (alreadyApplied) {
          logger.debug(`${job.company} — already applied, skipping.`);
          await store.update(job.id, { status: ApplicationStatus.APPLIED, notes: 'Already applied (detected on page)' });
          continue;
        }

        const applyType = await detectApplyType(page);

        if (applyType === 'company_site') {
          companySiteJobs.push(job);
          logger.info(`  [COMPANY SITE] ${job.title} at ${job.company} (score: ${job.matchScore}) — ${job.url}`);
        } else if (applyType === 'direct') {
          logger.debug(`  [DIRECT] ${job.title} at ${job.company} — use "apply --live" for this one.`);
        } else {
          logger.debug(`  [UNKNOWN] ${job.title} at ${job.company} — could not detect apply type.`);
        }
      } catch (err) {
        logger.debug(`Error checking ${job.company}: ${err instanceof Error ? err.message : err}`);
      }

      await delay(1000 + Math.random() * 1000);
    }
  } finally {
    await browserManager.close();
  }

  if (companySiteJobs.length === 0) {
    logger.info('No company-site (external redirect) jobs found above the score threshold.');
    return;
  }

  logger.success(`Found ${companySiteJobs.length} job(s) requiring manual application:`);

  // Export to file
  if (shouldExport) {
    const exportPath = resolveFromRoot('data', 'manual-apply-jobs.json');
    const exportData = companySiteJobs.map(j => ({
      title: j.title,
      company: j.company,
      location: j.location,
      matchScore: j.matchScore,
      matchedSkills: j.matchedSkills,
      url: j.url,
      salary: j.salary,
      experience: j.experience,
    }));
    await writeFile(exportPath, JSON.stringify(exportData, null, 2), 'utf-8');
    logger.success(`Exported to: ${exportPath}`);

    // Also export as a readable text file
    const textPath = resolveFromRoot('data', 'manual-apply-jobs.txt');
    const lines = companySiteJobs.map((j, i) =>
      `${i + 1}. [Score: ${j.matchScore}%] ${j.title}\n` +
      `   Company: ${j.company}\n` +
      `   Location: ${j.location}\n` +
      `   Skills: ${j.matchedSkills.join(', ')}\n` +
      `   Apply: ${j.url}\n`
    );
    await writeFile(textPath, `Manual Apply Jobs — ${new Date().toLocaleDateString()}\n${'='.repeat(50)}\n\n${lines.join('\n')}`, 'utf-8');
    logger.success(`Readable list: ${textPath}`);
  }

  // Open in browser
  if (shouldOpen) {
    logger.info('Opening jobs in browser...');
    for (const job of companySiteJobs) {
      openInBrowser(job.url);
      await store.update(job.id, {
        status: ApplicationStatus.SKIPPED,
        notes: `External redirect — opened in browser for manual apply (${new Date().toISOString()})`,
      });
      await delay(1500);
    }
    await store.save();
    logger.success(`Opened ${companySiteJobs.length} job(s) in your browser. Apply manually on each company site.`);
  }
}
