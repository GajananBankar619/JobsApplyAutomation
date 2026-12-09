// ABOUTME: Orchestrates LinkedIn Easy Apply with multi-step form handling.
// ABOUTME: Clicks through form pages, uploads resume, fills fields, submits. Reports failures.

import type { Page } from 'playwright';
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

const QUESTIONNAIRE_ANSWERS: Record<string, string> = {
  'current ctc': '11',
  'current salary': '11',
  'current compensation': '11',
  'expected ctc': '17',
  'expected salary': '17',
  'expected compensation': '17',
  'notice period': '30',
  'notice': '30',
  'experience': '6',
  'total experience': '6',
  'year': '6',
  'willing to relocate': 'Yes',
  'relocate': 'Yes',
  'relocation': 'Yes',
  'work authorization': 'Yes',
  'authorized': 'Yes',
  'legally authorized': 'Yes',
  'sponsor': 'No',
  'visa': 'No',
  'city': 'Nagpur',
  'location': 'Nagpur',
  'current location': 'Nagpur',
  'preferred location': 'Open to relocate across India',
  'proficien': '6',
  'playwright': '4',
  'selenium': '5',
  'typescript': '4',
  'javascript': '5',
  'java': '5',
  'api': '5',
  'automation': '6',
  'testing': '6',
  'manual testing': '3',
  'ci/cd': '4',
  'jenkins': '4',
  'git': '6',
  'agile': '6',
  'scrum': '6',
};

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

      // Look for Easy Apply button by text
      const easyApplyBtn = this.page.locator('button').filter({ hasText: /Easy Apply/i }).first();
      const hasEasyApply = await easyApplyBtn.isVisible({ timeout: 5000 }).catch(() => false);

      if (!hasEasyApply) {
        // Check for external apply
        const applyBtn = this.page.locator('button, a').filter({ hasText: /Apply/i }).first();
        const hasApply = await applyBtn.isVisible({ timeout: 2000 }).catch(() => false);
        if (hasApply) {
          return { ...base, success: false, flowType: 'external', failReason: 'external_redirect' };
        }
        return { ...base, success: false, flowType: 'unknown', failReason: 'no_button' };
      }

      if (dryRun) {
        logger.info(`[DRY RUN] Would Easy Apply to ${title} at ${company}`);
        return { ...base, success: true, flowType: 'easy_apply' };
      }

      // Click Easy Apply
      logger.info(`Clicking Easy Apply for ${jobId}...`);
      await easyApplyBtn.scrollIntoViewIfNeeded();
      await delay(500);
      await easyApplyBtn.click();
      await delay(3000 + Math.random() * 2000);

      // Handle the multi-step form
      const applied = await this.handleEasyApplyForm();
      if (applied) {
        logger.success(`Job ${jobId}: Easy Apply submitted.`);
        return { ...base, success: true, flowType: 'easy_apply' };
      }

      return { ...base, success: false, flowType: 'easy_apply', failReason: 'form_error', error: 'Could not complete Easy Apply form' };

    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logger.error(`Job ${jobId}: apply failed — ${message}`);
      return { ...base, success: false, flowType: 'unknown', error: message, failReason: 'error' };
    }
  }

  private async handleEasyApplyForm(): Promise<boolean> {
    const maxSteps = 12;

    for (let step = 0; step < maxSteps; step++) {
      await delay(1500 + Math.random() * 1000);

      // Scroll down inside the modal to reveal all fields
      await this.scrollModalContent();

      // Try to upload resume if file input exists
      await this.tryUploadResume();

      // Try to fill any empty text fields
      await this.tryFillFields();

      // Try to handle select/dropdown fields
      await this.tryFillSelects();

      // Try to select radio buttons (usually "Yes" options)
      await this.trySelectRadios();

      // Scroll down again after filling to reveal buttons
      await this.scrollModalContent();
      await delay(500);

      // Check for Submit button (final step)
      const submitBtn = this.page.locator('button').filter({ hasText: /Submit application/i }).first();
      if (await submitBtn.isVisible({ timeout: 1000 }).catch(() => false)) {
        await submitBtn.scrollIntoViewIfNeeded();
        await delay(500);
        await submitBtn.click();
        await delay(3000);
        logger.debug('Clicked Submit application.');
        return true;
      }

      // Check for Review button
      const reviewBtn = this.page.locator('button').filter({ hasText: /Review/i }).first();
      if (await reviewBtn.isVisible({ timeout: 1000 }).catch(() => false)) {
        await reviewBtn.scrollIntoViewIfNeeded();
        await delay(500);
        await reviewBtn.click();
        await delay(2000);
        logger.debug('Clicked Review.');
        continue;
      }

      // Check for Next button
      const nextBtn = this.page.locator('button').filter({ hasText: /^Next$/i }).first();
      if (await nextBtn.isVisible({ timeout: 1000 }).catch(() => false)) {
        await nextBtn.scrollIntoViewIfNeeded();
        await delay(500);
        await nextBtn.click();
        await delay(2000);
        logger.debug(`Clicked Next (step ${step + 1}).`);
        continue;
      }

      // Also try "Continue" button
      const continueBtn = this.page.locator('button').filter({ hasText: /Continue/i }).first();
      if (await continueBtn.isVisible({ timeout: 500 }).catch(() => false)) {
        await continueBtn.scrollIntoViewIfNeeded();
        await delay(500);
        await continueBtn.click();
        await delay(2000);
        logger.debug(`Clicked Continue (step ${step + 1}).`);
        continue;
      }

      // No button found — check if modal is gone (success) or stuck
      const modalGone = await this.isModalClosed();
      if (modalGone) {
        logger.debug('Modal closed — application may have been submitted.');
        return true;
      }

      logger.debug(`Step ${step + 1}: no actionable button. Trying to close.`);
      break;
    }

    await this.dismissModal();
    return false;
  }

  private async scrollModalContent(): Promise<void> {
    try {
      // Scroll the modal/dialog content area down to reveal hidden fields and buttons
      await this.page.evaluate(() => {
        const modal = document.querySelector('[role="dialog"]') ??
          document.querySelector('[class*="artdeco-modal"]') ??
          document.querySelector('[class*="easy-apply"]');
        if (modal) {
          const scrollable = modal.querySelector('[class*="body"], [class*="content"], div[style*="overflow"]') ?? modal;
          scrollable.scrollTop = scrollable.scrollHeight;
        }
      });
      await delay(500);
    } catch {
      // Best effort scroll
    }
  }

  private async tryUploadResume(): Promise<void> {
    try {
      const fileInput = this.page.locator('input[type="file"]').first();
      if (await fileInput.count() > 0) {
        await fileInput.setInputFiles(this.resumePath);
        logger.debug('Uploaded resume.');
        await delay(1500);
      }
    } catch {
      // File input may not be visible or already has a file
    }
  }

  private async tryFillFields(): Promise<void> {
    try {
      const labels = this.page.locator('label');
      const count = await labels.count();

      for (let i = 0; i < count; i++) {
        const label = labels.nth(i);
        const labelText = (await label.textContent() ?? '').toLowerCase().trim();
        if (!labelText) continue;

        // Find the associated input
        const forId = await label.getAttribute('for');
        if (!forId) continue;

        const input = this.page.locator(`#${forId}`);
        if (await input.count() === 0) continue;

        const tagName = await input.evaluate(el => el.tagName);
        const inputType = await input.getAttribute('type') ?? '';
        const currentValue = await input.inputValue().catch(() => '');

        // Skip if already filled
        if (currentValue && currentValue.length > 0) continue;

        // Skip non-text inputs
        if (tagName === 'SELECT' || inputType === 'file' || inputType === 'checkbox' || inputType === 'radio') continue;

        // Match label text to our answers
        const answer = this.matchAnswer(labelText);
        if (answer) {
          await input.fill(answer);
          logger.debug(`Filled "${labelText}" with "${answer}"`);
          await delay(300);
        }
      }
    } catch {
      // Best effort field filling
    }
  }

  private async tryFillSelects(): Promise<void> {
    try {
      const selects = this.page.locator('select');
      const count = await selects.count();

      for (let i = 0; i < count; i++) {
        const select = selects.nth(i);
        if (!await select.isVisible({ timeout: 500 }).catch(() => false)) continue;

        const currentVal = await select.inputValue().catch(() => '');
        if (currentVal && currentVal !== '' && currentVal !== 'Select an option') continue;

        // Get the label for this select
        const selectId = await select.getAttribute('id') ?? '';
        let labelText = '';
        if (selectId) {
          labelText = (await this.page.locator(`label[for="${selectId}"]`).textContent().catch(() => '')) ?? '';
        }
        labelText = labelText.toLowerCase().trim();

        // Try to match and select an appropriate option
        const options = await select.locator('option').allTextContents();
        if (options.length <= 1) continue;

        // For Yes/No dropdowns
        if (options.some(o => o.trim() === 'Yes')) {
          if (labelText.includes('relocat') || labelText.includes('authorized') || labelText.includes('willing')) {
            await select.selectOption({ label: 'Yes' });
            logger.debug(`Selected "Yes" for "${labelText.slice(0, 40)}"`);
            continue;
          }
        }

        // For experience-related dropdowns, pick the highest reasonable option
        if (labelText.includes('experience') || labelText.includes('year')) {
          const numOptions = options.filter(o => /^\d+$/.test(o.trim()));
          if (numOptions.length > 0) {
            const best = numOptions.find(o => parseInt(o.trim()) <= 6) ?? numOptions[numOptions.length - 1];
            await select.selectOption({ label: best.trim() });
            logger.debug(`Selected "${best.trim()}" for "${labelText.slice(0, 40)}"`);
          }
        }
      }
    } catch {
      // Best effort
    }
  }

  private async trySelectRadios(): Promise<void> {
    try {
      // Look for fieldsets with radio buttons — typically Yes/No questions
      const fieldsets = this.page.locator('fieldset');
      const count = await fieldsets.count();

      for (let i = 0; i < count; i++) {
        const fieldset = fieldsets.nth(i);
        const legendText = (await fieldset.locator('legend, span').first().textContent() ?? '').toLowerCase();

        // Try to select "Yes" for common questions
        const yesRadio = fieldset.locator('label').filter({ hasText: /^Yes$/i }).first();
        if (await yesRadio.isVisible({ timeout: 500 }).catch(() => false)) {
          const isChecked = await fieldset.locator('input[type="radio"]:checked').count() > 0;
          if (!isChecked) {
            await yesRadio.click();
            logger.debug(`Selected "Yes" for "${legendText.slice(0, 40)}"`);
            await delay(300);
          }
        }
      }
    } catch {
      // Best effort radio selection
    }
  }

  private matchAnswer(labelText: string): string | null {
    for (const [keyword, answer] of Object.entries(QUESTIONNAIRE_ANSWERS)) {
      if (labelText.includes(keyword)) return answer;
    }
    return null;
  }

  private async isModalClosed(): Promise<boolean> {
    // Check if the apply modal/overlay is gone
    const modalVisible = await this.page.locator('div[class*="artdeco-modal"], [role="dialog"]')
      .first().isVisible({ timeout: 1000 }).catch(() => false);
    return !modalVisible;
  }

  private async dismissModal(): Promise<void> {
    try {
      // Click X button
      const closeBtn = this.page.locator('button[aria-label="Dismiss"]').first();
      if (await closeBtn.isVisible({ timeout: 1000 }).catch(() => false)) {
        await closeBtn.click();
        await delay(1000);
      }
      // Click Discard if prompted
      const discardBtn = this.page.locator('button').filter({ hasText: /Discard/i }).first();
      if (await discardBtn.isVisible({ timeout: 1500 }).catch(() => false)) {
        await discardBtn.click();
        await delay(500);
      }
    } catch {
      // Best effort dismiss
    }
  }
}
