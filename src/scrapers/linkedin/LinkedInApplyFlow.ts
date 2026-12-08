// ABOUTME: Orchestrates the LinkedIn job application process with try-first-report-later pattern.
// ABOUTME: Attempts Easy Apply, tracks failures with reasons for manual follow-up.

import type { Page } from 'playwright';
import { LINKEDIN_SELECTORS } from './selectors.js';
import { logger } from '../../utils/logger.js';
import { delay } from '../../utils/rateLimit.js';

export interface LinkedInApplyResult {
  success: boolean;
  jobId: string;
  title: string;
  company: string;
  url: string;
  flowType: 'easy_apply' | 'external' | 'unknown';
  error?: string;
  failReason?: string;
}

export class LinkedInApplyFlow {
  constructor(
    private page: Page,
    private resumePath: string,
  ) {}

  async apply(
    jobUrl: string,
    jobId: string,
    title: string,
    company: string,
    dryRun: boolean,
  ): Promise<LinkedInApplyResult> {
    const base = { jobId, title, company, url: jobUrl };

    try {
      logger.info(`Navigating to LinkedIn job ${jobId}...`);
      await this.page.goto(jobUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });

      for (let tick = 0; tick < 10; tick++) {
        await delay(1500);
        const bodyLen = await this.page.locator('body').evaluate(el => (el as HTMLElement).innerText?.length ?? 0);
        if (bodyLen > 500) break;
      }
      await delay(1000 + Math.random() * 1500);

      // Check if already applied
      const alreadyApplied = await this.page.locator('body').evaluate(el => {
        const text = (el as HTMLElement).innerText ?? '';
        return text.includes('Applied') && (text.includes('ago') || text.includes('Applied'));
      }).catch(() => false);

      if (alreadyApplied) {
        logger.debug(`Job ${jobId}: already applied.`);
        return { ...base, success: false, flowType: 'easy_apply', failReason: 'already_applied' };
      }

      // Look for Easy Apply button
      const sel = LINKEDIN_SELECTORS.detail;
      const easyApplyBtn = await this.findVisibleElement(sel.easyApplyButton);

      if (easyApplyBtn) {
        if (dryRun) {
          logger.info(`[DRY RUN] Would Easy Apply to ${title} at ${company}`);
          return { ...base, success: true, flowType: 'easy_apply' };
        }

        logger.info(`Clicking Easy Apply for ${jobId}...`);
        await easyApplyBtn.click();
        await delay(2000 + Math.random() * 1000);

        const applied = await this.handleEasyApply();
        if (applied) {
          return { ...base, success: true, flowType: 'easy_apply' };
        }
        return { ...base, success: false, flowType: 'easy_apply', failReason: 'form_error', error: 'Easy Apply flow did not complete' };
      }

      // Check for external apply link
      const externalLink = await this.findVisibleElement(sel.externalApplyLink);
      if (externalLink) {
        logger.debug(`Job ${jobId}: external apply link found.`);
        return { ...base, success: false, flowType: 'external', failReason: 'external_redirect' };
      }

      // Check if login is required (LinkedIn shows limited info without login)
      const loginPrompt = await this.page.locator('a[href*="/login"], button[class*="sign-in"]').first()
        .isVisible({ timeout: 1000 }).catch(() => false);
      if (loginPrompt) {
        return { ...base, success: false, flowType: 'unknown', failReason: 'login_required' };
      }

      return { ...base, success: false, flowType: 'unknown', failReason: 'no_button' };

    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logger.error(`Job ${jobId}: apply failed — ${message}`);
      return { ...base, success: false, flowType: 'unknown', error: message, failReason: 'error' };
    }
  }

  private async handleEasyApply(): Promise<boolean> {
    const eaSel = LINKEDIN_SELECTORS.easyApply;
    const maxSteps = 8;

    for (let step = 0; step < maxSteps; step++) {
      await delay(1500 + Math.random() * 1000);

      // Check if modal is still visible
      const modalVisible = await this.page.locator(eaSel.modal).first()
        .isVisible({ timeout: 2000 }).catch(() => false);
      if (!modalVisible && step > 0) {
        // Modal closed — might have succeeded or been dismissed
        return true;
      }

      // Check for error messages
      const hasError = await this.page.locator(eaSel.errorMessage).first()
        .isVisible({ timeout: 500 }).catch(() => false);
      if (hasError) {
        logger.debug('Easy Apply form has validation errors — cannot proceed.');
        await this.dismissModal();
        return false;
      }

      // Try to upload resume if file input is visible
      const fileInput = await this.page.$(eaSel.uploadInput);
      if (fileInput) {
        try {
          await fileInput.setInputFiles(this.resumePath);
          logger.debug('Uploaded resume.');
          await delay(1000);
        } catch {
          logger.debug('Resume upload failed — may already be attached.');
        }
      }

      // Try Submit button first (final step)
      const submitBtn = await this.findVisibleElement(eaSel.submitButton);
      if (submitBtn) {
        await submitBtn.click();
        await delay(2000);
        logger.debug('Clicked Submit.');
        return true;
      }

      // Try Review button (second-to-last step)
      const reviewBtn = await this.findVisibleElement(eaSel.reviewButton);
      if (reviewBtn) {
        await reviewBtn.click();
        await delay(1500);
        logger.debug('Clicked Review.');
        continue;
      }

      // Try Next button (intermediate steps)
      const nextBtn = await this.findVisibleElement(eaSel.nextButton);
      if (nextBtn) {
        await nextBtn.click();
        await delay(1500);
        logger.debug('Clicked Next.');
        continue;
      }

      // No actionable button found — might be stuck
      logger.debug(`Easy Apply step ${step + 1}: no actionable button found.`);
      break;
    }

    await this.dismissModal();
    return false;
  }

  private async dismissModal(): Promise<void> {
    try {
      const closeBtn = await this.findVisibleElement(LINKEDIN_SELECTORS.easyApply.closeButton);
      if (closeBtn) {
        await closeBtn.click();
        await delay(1000);
      }
      const discardBtn = await this.findVisibleElement(LINKEDIN_SELECTORS.easyApply.discardButton);
      if (discardBtn) {
        await discardBtn.click();
        await delay(500);
      }
    } catch {
      // Modal dismiss is best-effort
    }
  }

  private async findVisibleElement(selector: string) {
    const selectors = selector.split(', ');
    for (const sel of selectors) {
      try {
        const el = await this.page.$(sel);
        if (el && await el.isVisible().catch(() => false)) return el;
      } catch { /* try next */ }
    }
    return null;
  }
}
