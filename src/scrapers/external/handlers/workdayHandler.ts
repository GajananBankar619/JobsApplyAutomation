// ABOUTME: Fills Workday career site application forms.
// ABOUTME: Uses data-automation-id selectors specific to Workday's DOM structure.

import type { Page } from 'playwright';
import type { ATSHandler, ApplicantData, ATSFillResult } from '../types.js';
import { logger } from '../../../utils/logger.js';
import { delay } from '../../../utils/rateLimit.js';

export class WorkdayHandler implements ATSHandler {
  async fillApplication(
    page: Page,
    data: ApplicantData,
    resumePath: string,
  ): Promise<ATSFillResult> {
    logger.info('Filling Workday application form...');

    try {
      await page.waitForLoadState('domcontentloaded', { timeout: 20000 });
      await delay(3000);

      // Step 1: Click "Apply" on the job posting page if present
      const applyClicked = await this.clickApplyButton(page);
      if (applyClicked) {
        await delay(3000);
        await page.waitForLoadState('domcontentloaded', { timeout: 15000 }).catch(() => {});
      }

      // Step 2: Handle "Apply Manually" / sign-in bypass
      const needsAccount = await this.bypassSignIn(page);
      if (needsAccount) {
        logger.warn('Workday: requires account creation — cannot automate');
        return { success: false, platform: 'workday', error: 'Workday requires account creation' };
      }
      await delay(2000);

      // Step 3: Fill the application form
      let filledCount = 0;

      // Name fields
      filledCount += await this.fillByAutomationId(page, 'legalNameSection_firstName', data.firstName);
      filledCount += await this.fillByAutomationId(page, 'legalNameSection_lastName', data.lastName);

      // Contact
      filledCount += await this.fillByAutomationId(page, 'email', data.email);
      filledCount += await this.fillByAutomationId(page, 'phone-number', data.phone);
      filledCount += await this.fillByAutomationId(page, 'phone-device-type', data.phone);

      // Address
      filledCount += await this.fillByAutomationId(page, 'addressSection_city', data.city);
      filledCount += await this.fillByAutomationId(page, 'addressSection_addressLine1', data.city);

      // LinkedIn
      filledCount += await this.fillByAutomationId(page, 'linkedinQuestion', data.linkedinUrl);

      // Also try common Workday field patterns with partial automation IDs
      const partialMatches: [string, string][] = [
        ['firstName', data.firstName],
        ['lastName', data.lastName],
        ['email', data.email],
        ['phone', data.phone],
        ['city', data.city],
      ];
      for (const [partial, value] of partialMatches) {
        const selector = `input[data-automation-id*="${partial}"]`;
        const input = page.locator(selector).first();
        if (await input.isVisible({ timeout: 500 }).catch(() => false)) {
          const currentVal = await input.inputValue().catch(() => '');
          if (!currentVal) {
            await input.fill(value);
            filledCount++;
            logger.debug(`Workday partial: ${partial} -> "${value.slice(0, 20)}"`);
            await delay(300);
          }
        }
      }

      // Fallback: try standard input matching by label/aria-label
      filledCount += await this.fillByLabelKeywords(page, data);

      // Upload resume
      const resumeUploaded = await this.uploadResume(page, resumePath);
      if (resumeUploaded) filledCount++;

      // Try to submit / click Next
      const submitted = await this.tryAdvance(page);

      logger.info(`Workday: filled ${filledCount} fields, submitted=${submitted}`);
      return {
        success: submitted && filledCount >= 2,
        platform: 'workday',
        error: filledCount < 2 ? `Only filled ${filledCount} fields` : undefined,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logger.error(`Workday handler error: ${message}`);
      return { success: false, platform: 'workday', error: message };
    }
  }

  private async clickApplyButton(page: Page): Promise<boolean> {
    // Workday's apply button uses data-automation-id
    const selectors = [
      '[data-automation-id="jobPostingApplyButton"]',
      'a[data-automation-id="applyButton"]',
      'button[data-automation-id="applyButton"]',
      'a[href*="/apply"]',
    ];
    for (const sel of selectors) {
      const btn = page.locator(sel).first();
      if (await btn.isVisible({ timeout: 2000 }).catch(() => false)) {
        await btn.click();
        logger.debug(`Workday: clicked apply button (${sel})`);
        return true;
      }
    }

    // Fallback: text-based
    const textBtn = page.locator('button, a').filter({ hasText: /^Apply$/i }).first();
    if (await textBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
      await textBtn.click();
      logger.debug('Workday: clicked "Apply" text button');
      return true;
    }
    return false;
  }

  private async bypassSignIn(page: Page): Promise<boolean> {
    // Look for "Apply Manually", "Apply without account", or "Use my resume" links
    const bypassTexts = [
      'apply manually',
      'apply without',
      'use my last application',
      'use my resume',
      'autofill with resume',
    ];
    for (const text of bypassTexts) {
      const link = page.locator('a, button').filter({ hasText: new RegExp(text, 'i') }).first();
      if (await link.isVisible({ timeout: 2000 }).catch(() => false)) {
        await link.click();
        logger.debug(`Workday: clicked "${text}" bypass`);
        await delay(2000);
        return false;
      }
    }

    // Check if we're stuck on a "Create Account" or "Sign In" page
    const createAccount = page.locator('h2, h3, div').filter({ hasText: /create account/i }).first();
    const signInPage = page.locator('h2, h3, div').filter({ hasText: /sign in/i }).first();
    const passwordField = page.locator('input[type="password"]').first();
    if (await passwordField.isVisible({ timeout: 2000 }).catch(() => false)) {
      if (await createAccount.isVisible({ timeout: 500 }).catch(() => false) ||
          await signInPage.isVisible({ timeout: 500 }).catch(() => false)) {
        return true;
      }
    }

    return false;
  }

  private async fillByAutomationId(page: Page, automationId: string, value: string): Promise<number> {
    const input = page.locator(`[data-automation-id="${automationId}"] input, input[data-automation-id="${automationId}"]`).first();
    if (!await input.isVisible({ timeout: 500 }).catch(() => false)) return 0;

    const currentVal = await input.inputValue().catch(() => '');
    if (currentVal && currentVal.length > 0) return 0;

    await input.fill(value);
    logger.debug(`Workday: ${automationId} -> "${value.slice(0, 20)}"`);
    await delay(300);
    return 1;
  }

  private async fillByLabelKeywords(page: Page, data: ApplicantData): Promise<number> {
    let count = 0;
    const labels = page.locator('label');
    const labelCount = await labels.count();

    const keywordMap: [string, string][] = [
      ['first name', data.firstName],
      ['last name', data.lastName],
      ['email', data.email],
      ['phone', data.phone],
      ['city', data.city],
      ['linkedin', data.linkedinUrl],
    ];

    for (let i = 0; i < labelCount; i++) {
      const label = labels.nth(i);
      const text = (await label.textContent() ?? '').toLowerCase().trim();
      if (!text) continue;

      for (const [keyword, value] of keywordMap) {
        if (!text.includes(keyword)) continue;

        const forId = await label.getAttribute('for').catch(() => '') ?? '';
        if (!forId) continue;

        const input = page.locator(`#${forId.replace(/([^\w-])/g, '\\$1')}`);
        if (await input.count() === 0) continue;

        const currentVal = await input.inputValue().catch(() => '');
        if (currentVal && currentVal.length > 0) continue;

        await input.fill(value);
        count++;
        logger.debug(`Workday label: "${text.slice(0, 30)}" -> "${value.slice(0, 20)}"`);
        await delay(300);
        break;
      }
    }
    return count;
  }

  private async uploadResume(page: Page, resumePath: string): Promise<boolean> {
    // Workday resume upload: drop zone or file input
    const selectors = [
      '[data-automation-id="resumeDropZone"] input[type="file"]',
      '[data-automation-id="file-upload-input-ref"]',
      'input[type="file"][data-automation-id*="resume"]',
      'input[type="file"]',
    ];

    for (const sel of selectors) {
      const fileInput = page.locator(sel).first();
      if (await fileInput.count() > 0) {
        try {
          await fileInput.setInputFiles(resumePath);
          logger.debug('Workday: resume uploaded');
          await delay(2000);
          return true;
        } catch {
          continue;
        }
      }
    }
    logger.debug('Workday: no file input found for resume');
    return false;
  }

  private async tryAdvance(page: Page): Promise<boolean> {
    const buttonTexts = ['submit', 'next', 'continue', 'save and continue', 'review'];
    for (const text of buttonTexts) {
      const btn = page.locator('button').filter({ hasText: new RegExp(`^${text}$`, 'i') }).first();
      if (await btn.isVisible({ timeout: 1000 }).catch(() => false)) {
        await btn.click();
        await delay(3000);
        logger.debug(`Workday: clicked "${text}"`);
        return true;
      }
    }

    // Try data-automation-id buttons
    const autoBtn = page.locator('[data-automation-id="bottom-navigation-next-button"], [data-automation-id="submit"]').first();
    if (await autoBtn.isVisible({ timeout: 1000 }).catch(() => false)) {
      await autoBtn.click();
      await delay(3000);
      logger.debug('Workday: clicked automation-id advance button');
      return true;
    }

    return false;
  }
}
