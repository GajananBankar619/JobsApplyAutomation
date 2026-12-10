// ABOUTME: Fills Lever career site application forms.
// ABOUTME: Uses Lever's .application-form structure with name/email/phone/resume fields.

import type { Page } from 'playwright';
import type { ATSHandler, ApplicantData, ATSFillResult } from '../types.js';
import { logger } from '../../../utils/logger.js';
import { delay } from '../../../utils/rateLimit.js';

export class LeverHandler implements ATSHandler {
  async fillApplication(
    page: Page,
    data: ApplicantData,
    resumePath: string,
  ): Promise<ATSFillResult> {
    logger.info('Filling Lever application form...');

    try {
      await page.waitForLoadState('domcontentloaded', { timeout: 15000 });
      await delay(2000);

      // If we're on the posting page (not the apply form), click "Apply for this job"
      const applyLink = page.locator('a, button').filter({ hasText: /apply for this job/i }).first();
      if (await applyLink.isVisible({ timeout: 2000 }).catch(() => false)) {
        await applyLink.click();
        await delay(2000);
        await page.waitForLoadState('domcontentloaded', { timeout: 10000 }).catch(() => {});
      }

      let filledCount = 0;

      // Lever's standard form fields
      const fieldMap: [string, string][] = [
        ['input[name="name"]', `${data.firstName} ${data.lastName}`],
        ['input[name="email"]', data.email],
        ['input[name="phone"]', data.phone],
        ['input[name="org"]', ''],
        ['input[name="urls[LinkedIn]"]', data.linkedinUrl],
        ['input[name="urls[Portfolio]"]', ''],
        ['input[name="urls[GitHub]"]', ''],
        ['input[name="urls[Twitter]"]', ''],
        ['input[name="urls[Other]"]', ''],
      ];

      for (const [selector, value] of fieldMap) {
        if (!value) continue;
        const input = page.locator(selector).first();
        if (!await input.isVisible({ timeout: 500 }).catch(() => false)) continue;

        const currentVal = await input.inputValue().catch(() => '');
        if (currentVal && currentVal.length > 0) continue;

        await input.fill(value);
        filledCount++;
        logger.debug(`Lever: ${selector} -> "${value.slice(0, 20)}"`);
        await delay(300);
      }

      // Fill additional text inputs by label matching
      filledCount += await this.fillByLabels(page, data);

      // Handle custom questions (textareas, selects)
      filledCount += await this.handleCustomQuestions(page, data);

      // Upload resume
      const resumeUploaded = await this.uploadResume(page, resumePath);
      if (resumeUploaded) filledCount++;

      // Submit
      const submitted = await this.trySubmit(page);

      logger.info(`Lever: filled ${filledCount} fields, submitted=${submitted}`);
      return {
        success: submitted && filledCount >= 2,
        platform: 'lever',
        error: filledCount < 2 ? `Only filled ${filledCount} fields` : undefined,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logger.error(`Lever handler error: ${message}`);
      return { success: false, platform: 'lever', error: message };
    }
  }

  private async fillByLabels(page: Page, data: ApplicantData): Promise<number> {
    let count = 0;
    const labels = page.locator('label');
    const labelCount = await labels.count();

    const keywordMap: [string, string][] = [
      ['current ctc', data.currentCTC],
      ['current salary', data.currentCTC],
      ['expected ctc', data.expectedCTC],
      ['expected salary', data.expectedCTC],
      ['notice period', data.noticePeriod],
      ['experience', data.experience],
      ['years', data.experience],
      ['city', data.city],
      ['location', data.city],
    ];

    for (let i = 0; i < labelCount; i++) {
      const label = labels.nth(i);
      const text = (await label.textContent() ?? '').toLowerCase().trim();
      if (!text) continue;

      for (const [keyword, value] of keywordMap) {
        if (!text.includes(keyword) || !value) continue;

        // Find the input associated with this label
        const forId = await label.getAttribute('for').catch(() => '') ?? '';
        let input: ReturnType<Page['locator']> | null = null;
        if (forId) {
          input = page.locator(`#${forId.replace(/([^\w-])/g, '\\$1')}`).first();
        }
        if (!input || await input.count() === 0) {
          // Try the next input sibling
          input = label.locator('xpath=following-sibling::input | following-sibling::*/input').first();
        }
        if (!input || await input.count() === 0) continue;

        const currentVal = await input.inputValue().catch(() => '');
        if (currentVal && currentVal.length > 0) continue;

        await input.fill(value);
        count++;
        logger.debug(`Lever label: "${text.slice(0, 30)}" -> "${value.slice(0, 20)}"`);
        await delay(300);
        break;
      }
    }
    return count;
  }

  private async handleCustomQuestions(page: Page, data: ApplicantData): Promise<number> {
    let count = 0;

    // Fill textareas (cover letter, additional info)
    const textareas = page.locator('.application-form textarea, textarea');
    const taCount = await textareas.count();
    for (let i = 0; i < taCount; i++) {
      const ta = textareas.nth(i);
      if (!await ta.isVisible({ timeout: 500 }).catch(() => false)) continue;
      const currentVal = await ta.inputValue().catch(() => '');
      if (currentVal && currentVal.length > 0) continue;
      await ta.fill(data.summary);
      count++;
      logger.debug('Lever: filled textarea with summary');
      await delay(300);
    }

    // Handle select dropdowns
    const selects = page.locator('.application-form select, .custom-question select');
    const selectCount = await selects.count();
    for (let i = 0; i < selectCount; i++) {
      const select = selects.nth(i);
      if (!await select.isVisible({ timeout: 500 }).catch(() => false)) continue;
      const currentVal = await select.inputValue().catch(() => '');
      if (currentVal && currentVal !== '') continue;

      const options = await select.locator('option').allTextContents();
      const yesOption = options.find(o => /^yes$/i.test(o.trim()));
      if (yesOption) {
        await select.selectOption({ label: yesOption.trim() });
        count++;
        logger.debug(`Lever: select -> "${yesOption.trim()}"`);
        await delay(300);
      }
    }

    return count;
  }

  private async uploadResume(page: Page, resumePath: string): Promise<boolean> {
    const selectors = [
      'input[type="file"][name="resume"]',
      '.application-form input[type="file"]',
      'input[type="file"]',
    ];

    for (const sel of selectors) {
      const fileInput = page.locator(sel).first();
      if (await fileInput.count() > 0) {
        try {
          await fileInput.setInputFiles(resumePath);
          logger.debug('Lever: resume uploaded');
          await delay(2000);
          return true;
        } catch {
          continue;
        }
      }
    }
    logger.debug('Lever: no file input found for resume');
    return false;
  }

  private async trySubmit(page: Page): Promise<boolean> {
    const selectors = [
      'button.postings-btn[type="submit"]',
      'button[type="submit"]',
      'input[type="submit"]',
    ];

    for (const sel of selectors) {
      const btn = page.locator(sel).first();
      if (await btn.isVisible({ timeout: 1000 }).catch(() => false)) {
        await btn.click();
        await delay(3000);
        logger.debug(`Lever: clicked submit (${sel})`);
        return true;
      }
    }

    // Text fallback
    const textBtn = page.locator('button').filter({ hasText: /submit application/i }).first();
    if (await textBtn.isVisible({ timeout: 1000 }).catch(() => false)) {
      await textBtn.click();
      await delay(3000);
      logger.debug('Lever: clicked "Submit application" button');
      return true;
    }

    return false;
  }
}
