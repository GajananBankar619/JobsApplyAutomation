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

// Dropdown questions → option text to select (partial match on option text)
const DROPDOWN_ANSWERS: Record<string, string> = {
  'current ctc': '11',
  'current annual': '11',
  'expected ctc': '17',
  'expected annual': '17',
  'notice period': '2 month',
  'degree': 'bachelor',
  'education': 'bachelor',
  'graduate': 'bachelor',
  'citizenship': 'citizen',
  'experience': '6',
  'total experience': '6',
};

// Radio questions → which option to click (Yes/No)
const RADIO_ANSWERS: Record<string, string> = {
  'relocate': 'Yes',
  'willing to relocate': 'Yes',
  'legally authorized': 'Yes',
  'authorized to work': 'Yes',
  'work authorization': 'Yes',
  'worked with': 'No',
  'worked at': 'No',
  'past': 'No',
  'sponsor': 'No',
  'visa': 'No',
  'disability': 'No',
  'veteran': 'No',
  'gender': 'Male',
};

// Text input questions → value to type
const TEXT_ANSWERS: Record<string, string> = {
  'current ctc': '11',
  'current salary': '1100000',
  'expected ctc': '17',
  'expected salary': '1700000',
  'notice period': '60',
  'notice': '60',
  'experience': '6',
  'total experience': '6',
  'year': '6',
  'city': 'Nagpur',
  'location': 'Nagpur',
  'playwright': '4',
  'selenium': '5',
  'typescript': '4',
  'javascript': '5',
  'java': '5',
  'api': '5',
  'automation': '6',
  'testing': '6',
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
      // Scope to the modal — LinkedIn uses a div with the apply form
      const modal = this.page.locator('[class*="artdeco-modal"], [role="dialog"]').first();
      const modalExists = await modal.count() > 0;
      const scope = modalExists ? modal : this.page;

      // Handle text inputs
      const labels = scope.locator('label');
      const count = await labels.count();

      for (let i = 0; i < count; i++) {
        const label = labels.nth(i);
        const labelText = (await label.textContent() ?? '').toLowerCase().trim();
        if (!labelText) continue;

        const forId = await label.getAttribute('for');
        if (!forId) continue;

        const escapedId = forId.replace(/([^\w-])/g, '\\$1');
        const input = this.page.locator(`#${escapedId}`);
        if (await input.count() === 0) continue;

        const tagName = await input.evaluate(el => el.tagName);
        const inputType = await input.getAttribute('type') ?? '';

        // Handle SELECT (dropdown) fields
        if (tagName === 'SELECT') {
          const currentVal = await input.inputValue().catch(() => '');
          if (currentVal && currentVal !== '' && !currentVal.includes('Select')) continue;

          const answer = this.matchDropdown(labelText);
          if (answer) {
            const options = await input.locator('option').allTextContents();
            const matchOption = options.find(o => o.toLowerCase().includes(answer.toLowerCase()));
            if (matchOption) {
              await input.selectOption({ label: matchOption.trim() });
              logger.debug(`Dropdown "${labelText.slice(0, 40)}" → "${matchOption.trim()}"`);
              await delay(500);
            }
          }
          continue;
        }

        // Skip non-text inputs
        if (inputType === 'file' || inputType === 'checkbox' || inputType === 'radio') continue;

        // Handle text/number inputs
        const currentValue = await input.inputValue().catch(() => '');
        if (currentValue && currentValue.length > 0) continue;

        const answer = this.matchText(labelText);
        if (answer) {
          await input.scrollIntoViewIfNeeded();
          await input.fill(answer);
          logger.debug(`Text "${labelText.slice(0, 40)}" → "${answer}"`);
          await delay(300);
        }
      }
    } catch (err) {
      logger.debug(`Field filling error: ${err instanceof Error ? err.message : err}`);
    }
  }

  private async trySelectRadios(): Promise<void> {
    try {
      const modal = this.page.locator('[class*="artdeco-modal"], [role="dialog"]').first();
      const modalExists = await modal.count() > 0;
      const scope = modalExists ? modal : this.page;

      const fieldsets = scope.locator('fieldset');
      const count = await fieldsets.count();

      for (let i = 0; i < count; i++) {
        const fieldset = fieldsets.nth(i);
        const legendText = (await fieldset.locator('legend, span').first().textContent() ?? '').toLowerCase().trim();
        if (!legendText) continue;

        // Check if already answered
        const isChecked = await fieldset.locator('input[type="radio"]:checked').count() > 0;
        if (isChecked) continue;

        // Match question text to our radio answers
        const answer = this.matchRadio(legendText);
        if (answer) {
          const radioLabel = fieldset.locator('label').filter({ hasText: new RegExp(`^${answer}$`, 'i') }).first();
          if (await radioLabel.isVisible({ timeout: 500 }).catch(() => false)) {
            await radioLabel.scrollIntoViewIfNeeded();
            await radioLabel.click();
            logger.debug(`Radio "${legendText.slice(0, 40)}" → "${answer}"`);
            await delay(400);
          }
        }
      }
    } catch (err) {
      logger.debug(`Radio selection error: ${err instanceof Error ? err.message : err}`);
    }
  }

  private matchDropdown(labelText: string): string | null {
    for (const [keyword, answer] of Object.entries(DROPDOWN_ANSWERS)) {
      if (labelText.includes(keyword)) return answer;
    }
    return null;
  }

  private matchRadio(questionText: string): string | null {
    for (const [keyword, answer] of Object.entries(RADIO_ANSWERS)) {
      if (questionText.includes(keyword)) return answer;
    }
    return null;
  }

  private matchText(labelText: string): string | null {
    for (const [keyword, answer] of Object.entries(TEXT_ANSWERS)) {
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
