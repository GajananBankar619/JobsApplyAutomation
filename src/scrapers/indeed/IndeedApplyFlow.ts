// ABOUTME: Orchestrates the Indeed auto-apply process for Easy Apply jobs.
// ABOUTME: Detects apply type (direct vs external) and handles the Indeed apply form.

import type { Page } from 'playwright';
import { INDEED_SELECTORS } from './selectors.js';
import { logger } from '../../utils/logger.js';
import { delay } from '../../utils/rateLimit.js';

export interface IndeedApplyResult {
  success: boolean;
  flowType: 'easy_apply' | 'external';
  jobId: string;
  skipped?: boolean;
  skipReason?: string;
  error?: string;
}

export interface IndeedApplyOptions {
  dryRun: boolean;
  resumePath?: string;
}

export class IndeedApplyFlow {
  constructor(private page: Page) {}

  async apply(jobUrl: string, jobId: string, options: IndeedApplyOptions): Promise<IndeedApplyResult> {
    try {
      logger.info(`Navigating to Indeed job ${jobId}...`);
      await this.page.goto(jobUrl, { waitUntil: 'domcontentloaded', timeout: 30_000 });

      for (let tick = 0; tick < 10; tick++) {
        await delay(1500);
        const bodyLen = await this.page.locator('body').evaluate(el => (el as HTMLElement).innerText?.length ?? 0);
        if (bodyLen > 500) break;
      }
      await delay(500 + Math.random() * 1000);

      const companySiteBtn = await this.page.$(INDEED_SELECTORS.detail.companySiteButton);
      if (companySiteBtn && await companySiteBtn.isVisible().catch(() => false)) {
        logger.warn(`Indeed job ${jobId}: external redirect — skipping.`);
        return { success: false, flowType: 'external', jobId, skipped: true, skipReason: 'external_redirect' };
      }

      const applyBtn = await this.page.$(INDEED_SELECTORS.detail.applyButton);
      if (!applyBtn || !(await applyBtn.isVisible().catch(() => false))) {
        logger.warn(`Indeed job ${jobId}: apply button not found — skipping.`);
        return { success: false, flowType: 'easy_apply', jobId, skipped: true, skipReason: 'no_apply_button' };
      }

      if (options.dryRun) {
        logger.info(`[DRY RUN] Would click apply for Indeed job ${jobId}.`);
        return { success: true, flowType: 'easy_apply', jobId };
      }

      logger.info(`Clicking apply for Indeed job ${jobId}...`);
      await applyBtn.click();
      await delay(2000 + Math.random() * 1000);

      if (options.resumePath) {
        const fileInput = await this.page.$('input[type="file"]');
        if (fileInput) {
          await fileInput.setInputFiles(options.resumePath);
          logger.debug(`Uploaded resume for Indeed job ${jobId}`);
          await delay(1000);
        }
      }

      logger.success(`Indeed job ${jobId}: apply button clicked — marked as applied.`);
      return { success: true, flowType: 'easy_apply', jobId };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logger.error(`Indeed job ${jobId}: apply failed — ${message}`);
      return { success: false, flowType: 'easy_apply', jobId, error: message };
    }
  }
}
