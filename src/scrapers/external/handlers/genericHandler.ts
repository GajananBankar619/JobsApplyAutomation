// ABOUTME: Fallback form filler for career sites with no specific ATS handler.
// ABOUTME: Uses heuristic keyword matching on input labels, aria-labels, and placeholders.

import type { Page } from 'playwright';
import type { ATSHandler, ApplicantData, ATSFillResult } from '../types.js';
import { logger } from '../../../utils/logger.js';
import { delay } from '../../../utils/rateLimit.js';

const FIELD_MAP: Record<string, keyof ApplicantData | 'resume'> = {
  'first name': 'firstName',
  'first_name': 'firstName',
  'firstname': 'firstName',
  'given name': 'firstName',
  'last name': 'lastName',
  'last_name': 'lastName',
  'lastname': 'lastName',
  'family name': 'lastName',
  'surname': 'lastName',
  'full name': 'firstName',
  'name': 'firstName',
  'email': 'email',
  'e-mail': 'email',
  'email address': 'email',
  'phone': 'phone',
  'phone number': 'phone',
  'mobile': 'phone',
  'mobile number': 'phone',
  'telephone': 'phone',
  'contact number': 'phone',
  'linkedin': 'linkedinUrl',
  'linkedin url': 'linkedinUrl',
  'linkedin profile': 'linkedinUrl',
  'city': 'city',
  'location': 'city',
  'current location': 'city',
  'current city': 'city',
  'current ctc': 'currentCTC',
  'current salary': 'currentCTC',
  'expected ctc': 'expectedCTC',
  'expected salary': 'expectedCTC',
  'salary expectation': 'expectedCTC',
  'notice period': 'noticePeriod',
  'notice': 'noticePeriod',
  'experience': 'experience',
  'years of experience': 'experience',
  'total experience': 'experience',
  'cover letter': 'summary',
  'summary': 'summary',
  'about you': 'summary',
};

function resolveFieldValue(data: ApplicantData, field: keyof ApplicantData | 'resume'): string | null {
  if (field === 'resume') return null;
  if (field === 'firstName') return `${data.firstName} ${data.lastName}`;
  return data[field] ?? null;
}

function matchFieldPurpose(text: string): keyof ApplicantData | 'resume' | null {
  const lower = text.toLowerCase().trim();
  // Sort by key length descending so "first name" matches before "name"
  const sorted = Object.entries(FIELD_MAP).sort((a, b) => b[0].length - a[0].length);
  for (const [keyword, field] of sorted) {
    if (lower.includes(keyword)) return field;
  }
  return null;
}

export class GenericHandler implements ATSHandler {
  async fillApplication(
    page: Page,
    data: ApplicantData,
    resumePath: string,
  ): Promise<ATSFillResult> {
    logger.info('Using generic form filler for external career site...');
    let filledCount = 0;

    try {
      await page.waitForLoadState('domcontentloaded', { timeout: 15000 });
      await delay(2000);

      // Dismiss cookie consent banners that block interaction
      await this.dismissCookieConsent(page);

      // If this is a job details page (not an application form), click the Apply button
      // This may switch us to a new tab if the apply button opens one
      const activePage = await this.clickSecondaryApply(page);

      // Fill text inputs
      const inputs = activePage.locator('input[type="text"], input[type="email"], input[type="tel"], input[type="number"], input[type="url"], input:not([type]):not([type="hidden"]):not([type="radio"]):not([type="checkbox"]):not([type="file"]), textarea');
      const inputCount = await inputs.count();

      for (let i = 0; i < inputCount; i++) {
        const input = inputs.nth(i);
        if (!await input.isVisible({ timeout: 500 }).catch(() => false)) continue;

        const currentValue = await input.inputValue().catch(() => '');
        if (currentValue && currentValue.length > 0) continue;

        const context = await this.getInputContext(input);
        if (!context) continue;

        const field = matchFieldPurpose(context);
        if (!field || field === 'resume') continue;

        const value = resolveFieldValue(data, field);
        if (!value) continue;

        await input.scrollIntoViewIfNeeded().catch(() => {});
        await input.fill(value);
        filledCount++;
        logger.debug(`Generic fill: "${context.slice(0, 40)}" -> "${value.slice(0, 20)}"`);
        await delay(300);
      }

      // Fill select dropdowns
      const selects = activePage.locator('select');
      const selectCount = await selects.count();
      for (let i = 0; i < selectCount; i++) {
        const select = selects.nth(i);
        if (!await select.isVisible({ timeout: 500 }).catch(() => false)) continue;
        const currentVal = await select.inputValue().catch(() => '');
        if (currentVal && currentVal !== '') continue;

        const context = await this.getInputContext(select);
        if (!context) continue;

        const field = matchFieldPurpose(context);
        if (!field || field === 'resume') continue;

        const value = resolveFieldValue(data, field);
        if (!value) continue;

        // Try to find matching option
        const options = await select.locator('option').allTextContents();
        const matchOption = options.find(o => o.toLowerCase().includes(value.toLowerCase()));
        if (matchOption) {
          await select.selectOption({ label: matchOption.trim() });
          filledCount++;
          logger.debug(`Generic select: "${context.slice(0, 40)}" -> "${matchOption.trim()}"`);
          await delay(300);
        }
      }

      // Upload resume to any file input
      const fileInputs = activePage.locator('input[type="file"]');
      const fileCount = await fileInputs.count();
      for (let i = 0; i < fileCount; i++) {
        try {
          await fileInputs.nth(i).setInputFiles(resumePath);
          filledCount++;
          logger.debug('Generic: uploaded resume');
          await delay(1000);
          break;
        } catch {
          continue;
        }
      }

      // Check agree/consent checkboxes
      const checkboxes = activePage.locator('input[type="checkbox"]');
      const cbCount = await checkboxes.count();
      for (let i = 0; i < cbCount; i++) {
        const cb = checkboxes.nth(i);
        if (await cb.isChecked().catch(() => true)) continue;
        const context = await this.getInputContext(cb);
        if (!context) continue;
        const lower = context.toLowerCase();
        if (['agree', 'consent', 'terms', 'accept', 'confirm'].some(kw => lower.includes(kw))) {
          await cb.check({ force: true }).catch(() => {});
          logger.debug(`Generic checkbox: "${context.slice(0, 40)}"`);
          await delay(200);
        }
      }

      // Try to click submit
      const submitted = await this.trySubmit(activePage);

      logger.info(`Generic handler: filled ${filledCount} fields, submit=${submitted}`);
      return {
        success: submitted && filledCount >= 2,
        platform: 'unknown',
        error: filledCount < 2 ? `Only filled ${filledCount} fields` : undefined,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logger.error(`Generic handler error: ${message}`);
      return { success: false, platform: 'unknown', error: message };
    }
  }

  private async dismissCookieConsent(page: Page): Promise<void> {
    const consentTexts = [
      'accept all', 'accept cookies', 'accept all cookies', 'allow all',
      'agree', 'i agree', 'got it', 'ok', 'allow',
    ];
    for (const text of consentTexts) {
      const btn = page.locator('button, a').filter({ hasText: new RegExp(`^${text}$`, 'i') }).first();
      if (await btn.isVisible({ timeout: 1000 }).catch(() => false)) {
        await btn.click();
        logger.debug(`Generic: dismissed cookie consent ("${text}")`);
        await delay(1000);
        return;
      }
    }
  }

  private async clickSecondaryApply(page: Page): Promise<Page> {
    const applyTexts = [
      'apply for this job', 'apply now', 'apply to this job',
      'apply for this position', 'apply for job', 'apply for role',
      'start application', 'begin application',
      'apply to position', 'apply here',
    ];
    for (const text of applyTexts) {
      const btn = page.locator('button, a').filter({ hasText: new RegExp(text, 'i') }).first();
      if (await btn.isVisible({ timeout: 1500 }).catch(() => false)) {
        // Track pages before click so we can detect new tabs
        const pagesBefore = page.context().pages().length;

        await btn.click();
        logger.debug(`Generic: clicked secondary apply button ("${text}")`);
        await delay(3000);

        // Check if a new tab opened
        const pagesAfter = page.context().pages();
        if (pagesAfter.length > pagesBefore) {
          const newTab = pagesAfter[pagesAfter.length - 1];
          logger.debug(`Generic: secondary apply opened new tab: ${newTab.url().slice(0, 80)}`);
          await newTab.waitForLoadState('domcontentloaded', { timeout: 15000 }).catch(() => {});
          await delay(2000);
          await this.dismissCookieConsent(newTab);
          return newTab;
        }

        // Same-page navigation
        await page.waitForLoadState('domcontentloaded', { timeout: 10000 }).catch(() => {});
        await delay(1000);
        await this.dismissCookieConsent(page);
        return page;
      }
    }
    return page;
  }

  private async getInputContext(input: ReturnType<Page['locator']>): Promise<string | null> {
    // Priority 1: label[for] association
    const id = await input.getAttribute('id').catch(() => '') ?? '';
    if (id) {
      const label = input.page().locator(`label[for="${id.replace(/([^\w-])/g, '\\$1')}"]`);
      const labelText = await label.textContent().catch(() => '') ?? '';
      if (labelText.trim()) return labelText.trim();
    }

    // Priority 2: aria-label
    const ariaLabel = await input.getAttribute('aria-label').catch(() => '') ?? '';
    if (ariaLabel.trim()) return ariaLabel.trim();

    // Priority 3: placeholder
    const placeholder = await input.getAttribute('placeholder').catch(() => '') ?? '';
    if (placeholder.trim()) return placeholder.trim();

    // Priority 4: name attribute
    const name = await input.getAttribute('name').catch(() => '') ?? '';
    if (name.trim()) return name.trim();

    // Priority 5: walk up DOM for nearby label text
    const nearby = await input.evaluate((el) => {
      let container: Element | null = el;
      for (let d = 0; d < 5 && container; d++) {
        const label = container.querySelector('label');
        if (label?.textContent?.trim()) return label.textContent.trim();
        const prevSib = container.previousElementSibling;
        if (prevSib) {
          const text = prevSib.textContent?.trim();
          if (text && text.length > 1 && text.length < 200) return text;
        }
        container = container.parentElement;
      }
      return '';
    });
    return nearby || null;
  }

  private async trySubmit(page: Page): Promise<boolean> {
    const submitTexts = ['submit application', 'submit', 'apply now', 'apply', 'send application', 'complete application'];

    for (const text of submitTexts) {
      const btn = page.locator('button, input[type="submit"]').filter({ hasText: new RegExp(text, 'i') }).first();
      if (await btn.isVisible({ timeout: 1000 }).catch(() => false)) {
        await btn.scrollIntoViewIfNeeded().catch(() => {});
        await delay(500);
        await btn.click();
        await delay(3000);
        logger.debug(`Generic: clicked submit button with text "${text}"`);
        return true;
      }
    }

    // Try submit-looking links
    for (const text of submitTexts.slice(0, 3)) {
      const link = page.locator('a').filter({ hasText: new RegExp(text, 'i') }).first();
      if (await link.isVisible({ timeout: 500 }).catch(() => false)) {
        await link.click();
        await delay(3000);
        logger.debug(`Generic: clicked submit link with text "${text}"`);
        return true;
      }
    }

    logger.debug('Generic: no submit button found');
    return false;
  }
}
