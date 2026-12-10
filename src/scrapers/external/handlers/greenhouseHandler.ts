// ABOUTME: Fills Greenhouse career site application forms.
// ABOUTME: Uses Greenhouse's standard form IDs (#first_name, #last_name, #email, etc.).

import type { Page } from 'playwright';
import type { ATSHandler, ApplicantData, ATSFillResult } from '../types.js';
import { logger } from '../../../utils/logger.js';
import { delay } from '../../../utils/rateLimit.js';

export class GreenhouseHandler implements ATSHandler {
  async fillApplication(
    page: Page,
    data: ApplicantData,
    resumePath: string,
  ): Promise<ATSFillResult> {
    logger.info('Filling Greenhouse application form...');

    try {
      await page.waitForLoadState('domcontentloaded', { timeout: 15000 });
      await delay(2000);

      let filledCount = 0;

      // Greenhouse uses well-known element IDs
      const fieldMap: [string, string][] = [
        ['#first_name', data.firstName],
        ['#last_name', data.lastName],
        ['#email', data.email],
        ['#phone', data.phone],
        ['#job_application_location', data.city],
        ['#job_application_linkedin_profile_url', data.linkedinUrl],
        ['input[name="job_application[first_name]"]', data.firstName],
        ['input[name="job_application[last_name]"]', data.lastName],
        ['input[name="job_application[email]"]', data.email],
        ['input[name="job_application[phone]"]', data.phone],
        ['input[name="job_application[location]"]', data.city],
      ];

      for (const [selector, value] of fieldMap) {
        const input = page.locator(selector).first();
        if (!await input.isVisible({ timeout: 500 }).catch(() => false)) continue;

        const currentVal = await input.inputValue().catch(() => '');
        if (currentVal && currentVal.length > 0) continue;

        await input.fill(value);
        filledCount++;
        logger.debug(`Greenhouse: ${selector} -> "${value.slice(0, 20)}"`);
        await delay(300);
      }

      // Fill cover letter / summary textareas
      const textareas = page.locator('textarea');
      const taCount = await textareas.count();
      for (let i = 0; i < taCount; i++) {
        const ta = textareas.nth(i);
        if (!await ta.isVisible({ timeout: 500 }).catch(() => false)) continue;
        const currentVal = await ta.inputValue().catch(() => '');
        if (currentVal && currentVal.length > 0) continue;

        const name = await ta.getAttribute('name').catch(() => '') ?? '';
        const id = await ta.getAttribute('id').catch(() => '') ?? '';
        const context = `${name} ${id}`.toLowerCase();

        if (context.includes('cover') || context.includes('letter') || context.includes('additional')) {
          await ta.fill(data.summary);
          filledCount++;
          logger.debug(`Greenhouse: textarea "${context.slice(0, 30)}" -> summary`);
          await delay(300);
        }
      }

      // Handle custom questions (selects, radios)
      filledCount += await this.handleCustomQuestions(page, data);

      // Upload resume
      const resumeUploaded = await this.uploadResume(page, resumePath);
      if (resumeUploaded) filledCount++;

      // Check consent/agreement checkboxes
      await this.checkConsentBoxes(page);

      // Submit
      const submitted = await this.trySubmit(page);

      logger.info(`Greenhouse: filled ${filledCount} fields, submitted=${submitted}`);
      return {
        success: submitted && filledCount >= 2,
        platform: 'greenhouse',
        error: filledCount < 2 ? `Only filled ${filledCount} fields` : undefined,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logger.error(`Greenhouse handler error: ${message}`);
      return { success: false, platform: 'greenhouse', error: message };
    }
  }

  private async handleCustomQuestions(page: Page, data: ApplicantData): Promise<number> {
    let count = 0;

    // Handle select dropdowns for custom questions
    const selects = page.locator('select');
    const selectCount = await selects.count();
    for (let i = 0; i < selectCount; i++) {
      const select = selects.nth(i);
      if (!await select.isVisible({ timeout: 500 }).catch(() => false)) continue;

      const currentVal = await select.inputValue().catch(() => '');
      if (currentVal && currentVal !== '') continue;

      // Try to find an appropriate option (prefer "Yes" for boolean questions)
      const options = await select.locator('option').allTextContents();
      const yesOption = options.find(o => /^yes$/i.test(o.trim()));
      if (yesOption) {
        await select.selectOption({ label: yesOption.trim() });
        count++;
        logger.debug(`Greenhouse: select -> "${yesOption.trim()}"`);
        await delay(300);
      }
    }

    return count;
  }

  private async uploadResume(page: Page, resumePath: string): Promise<boolean> {
    const selectors = [
      'input[type="file"]#resume',
      'input[type="file"][name="resume"]',
      'input[type="file"][name*="resume"]',
      '#resume_upload input[type="file"]',
      '.drop-zone input[type="file"]',
      'input[type="file"]',
    ];

    for (const sel of selectors) {
      const fileInput = page.locator(sel).first();
      if (await fileInput.count() > 0) {
        try {
          await fileInput.setInputFiles(resumePath);
          logger.debug('Greenhouse: resume uploaded');
          await delay(2000);
          return true;
        } catch {
          continue;
        }
      }
    }
    logger.debug('Greenhouse: no file input found for resume');
    return false;
  }

  private async checkConsentBoxes(page: Page): Promise<void> {
    const checkboxes = page.locator('input[type="checkbox"]');
    const count = await checkboxes.count();

    for (let i = 0; i < count; i++) {
      const cb = checkboxes.nth(i);
      if (await cb.isChecked().catch(() => true)) continue;
      if (!await cb.isVisible({ timeout: 500 }).catch(() => false)) continue;

      // Check any consent/data processing/terms checkboxes
      const context = await cb.evaluate((el) => {
        const parent = el.closest('div, label, fieldset');
        return parent?.textContent?.trim().slice(0, 200) ?? '';
      });
      const lower = context.toLowerCase();
      if (['consent', 'agree', 'terms', 'data processing', 'privacy', 'acknowledge'].some(kw => lower.includes(kw))) {
        await cb.check({ force: true }).catch(() => {});
        logger.debug(`Greenhouse: checked consent box`);
        await delay(200);
      }
    }
  }

  private async trySubmit(page: Page): Promise<boolean> {
    const selectors = [
      '#submit_app',
      'button[type="submit"]',
      'input[type="submit"]',
    ];

    for (const sel of selectors) {
      const btn = page.locator(sel).first();
      if (await btn.isVisible({ timeout: 1000 }).catch(() => false)) {
        await btn.click();
        await delay(3000);
        logger.debug(`Greenhouse: clicked submit (${sel})`);
        return true;
      }
    }

    // Text fallback
    const textBtn = page.locator('button, input[type="submit"]').filter({ hasText: /submit/i }).first();
    if (await textBtn.isVisible({ timeout: 1000 }).catch(() => false)) {
      await textBtn.click();
      await delay(3000);
      logger.debug('Greenhouse: clicked submit text button');
      return true;
    }

    return false;
  }
}
