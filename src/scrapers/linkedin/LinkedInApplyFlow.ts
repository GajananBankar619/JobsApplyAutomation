// ABOUTME: Orchestrates LinkedIn Easy Apply with multi-step form handling.
// ABOUTME: Clicks through form pages, uploads resume, fills fields, submits. Reports failures.

import type { Page } from 'playwright';
import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import { logger } from '../../utils/logger.js';
import { delay } from '../../utils/rateLimit.js';
import { resolveFromRoot } from '../../utils/fileHelpers.js';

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

// Dropdown questions -> option text to select (partial match on option text)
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
  'proficiency': 'professional',
  'language': 'english',
  'fluency': 'professional',
};

// Radio questions -> which option to click (Yes/No)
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
  'commute': 'Yes',
  'background check': 'Yes',
  'drug test': 'Yes',
  'certif': 'Yes',
};

// Text input questions -> value to type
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
  'phone': '8605520825',
  'mobile': '8605520825',
  'email': 'gajananbankar1999@gmail.com',
  'linkedin': 'linkedin.com/in/gajanan-bankar-219237179',
  'website': 'linkedin.com/in/gajanan-bankar-219237179',
  'summary': 'Automation Test Engineer with 6+ years experience in Playwright, Selenium, TypeScript',
  'headline': 'Senior Test Automation Engineer',
  'address': 'Nagpur, Maharashtra',
  'zip': '440001',
  'pincode': '440001',
  'postal': '440001',
  'playwright': '4',
  'selenium': '5',
  'typescript': '4',
  'javascript': '5',
  'java': '5',
  'api': '5',
  'automation': '6',
  'testing': '6',
};

// Checkbox label keywords that should be auto-checked
const CHECKBOX_AUTO_CHECK = [
  'agree', 'certif', 'confirm', 'accept', 'terms', 'acknowledge', 'consent',
];

export class LinkedInApplyFlow {
  private currentJobId = '';

  constructor(private page: Page) {}

  async apply(
    jobUrl: string,
    jobId: string,
    title: string,
    company: string,
    dryRun: boolean,
    resumePath: string,
  ): Promise<LinkedInApplyResult> {
    const base = { jobId, title, company, url: jobUrl };
    this.currentJobId = jobId;

    try {
      logger.info(`Navigating to LinkedIn job ${jobId}...`);
      await this.page.goto(jobUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });

      for (let tick = 0; tick < 10; tick++) {
        await delay(1500);
        const bodyLen = await this.page.locator('body').evaluate(el => (el as HTMLElement).innerText?.length ?? 0);
        if (bodyLen > 500) break;
      }
      await delay(1000 + Math.random() * 1500);

      // Check if already applied to this job
      const alreadyApplied = await this.page.locator('span, button')
        .filter({ hasText: /^Applied$/i })
        .first().isVisible({ timeout: 2000 }).catch(() => false);

      if (alreadyApplied) {
        logger.info(`Job ${jobId}: already applied — skipping.`);
        return { ...base, success: false, flowType: 'easy_apply', failReason: 'already_applied' };
      }

      // Look for Easy Apply button by text
      const easyApplyBtn = this.page.locator('button').filter({ hasText: /Easy Apply/i }).first();
      const hasEasyApply = await easyApplyBtn.isVisible({ timeout: 5000 }).catch(() => false);

      if (!hasEasyApply) {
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
      const applied = await this.handleEasyApplyForm(resumePath);
      if (applied) {
        logger.success(`Job ${jobId}: Easy Apply submitted.`);
        return { ...base, success: true, flowType: 'easy_apply' };
      }

      await this.takeDebugScreenshot('form_error');
      return { ...base, success: false, flowType: 'easy_apply', failReason: 'form_error', error: 'Could not complete Easy Apply form' };

    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logger.error(`Job ${jobId}: apply failed — ${message}`);
      await this.takeDebugScreenshot('exception');
      return { ...base, success: false, flowType: 'unknown', error: message, failReason: 'error' };
    }
  }

  private async handleEasyApplyForm(resumePath: string): Promise<boolean> {
    const maxSteps = 12;

    for (let step = 0; step < maxSteps; step++) {
      await delay(1500 + Math.random() * 1000);

      await this.scrollModalContent();
      await this.tryUploadResume(resumePath);
      await this.tryFillFields();
      await this.trySelectRadios();
      await this.tryCheckBoxes();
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

      // Try advancing the form with Review/Next/Continue
      const advanced = await this.tryAdvanceForm(step);
      if (advanced === 'advanced') continue;
      if (advanced === 'submitted') return true;

      // No button found — check if modal closed (success) or stuck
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

  private async tryAdvanceForm(step: number): Promise<'advanced' | 'submitted' | 'stuck'> {
    const buttons = [
      { locator: this.page.locator('button').filter({ hasText: /Review/i }).first(), label: 'Review' },
      { locator: this.page.locator('button').filter({ hasText: /^Next$/i }).first(), label: 'Next' },
      { locator: this.page.locator('button').filter({ hasText: /Continue/i }).first(), label: 'Continue' },
    ];

    for (const btn of buttons) {
      if (await btn.locator.isVisible({ timeout: 1000 }).catch(() => false)) {
        await btn.locator.scrollIntoViewIfNeeded();
        await delay(500);
        await btn.locator.click();
        await delay(2000);
        logger.debug(`Clicked ${btn.label} (step ${step + 1}).`);

        // Check for validation errors after clicking
        const hasErrors = await this.checkValidationErrors();
        if (hasErrors) {
          logger.warn(`Step ${step + 1}: validation errors after ${btn.label}. Retrying field fill...`);
          await this.tryFillFields();
          await this.trySelectRadios();
          await this.tryCheckBoxes();

          // Try the same button again
          await btn.locator.scrollIntoViewIfNeeded().catch(() => {});
          await delay(300);
          await btn.locator.click().catch(() => {});
          await delay(2000);

          const stillHasErrors = await this.checkValidationErrors();
          if (stillHasErrors) {
            logger.error(`Step ${step + 1}: validation errors persist — cannot proceed.`);
            await this.takeDebugScreenshot(`validation_step${step + 1}`);
            return 'stuck';
          }
        }

        // Check if Submit appeared after Review
        const submitBtn = this.page.locator('button').filter({ hasText: /Submit application/i }).first();
        if (await submitBtn.isVisible({ timeout: 1000 }).catch(() => false)) {
          await submitBtn.scrollIntoViewIfNeeded();
          await delay(500);
          await submitBtn.click();
          await delay(3000);
          logger.debug('Clicked Submit application after advance.');
          return 'submitted';
        }

        return 'advanced';
      }
    }

    return 'stuck';
  }

  private async checkValidationErrors(): Promise<boolean> {
    try {
      const errors = this.page.locator('div.artdeco-inline-feedback--error');
      const count = await errors.count();
      if (count > 0) {
        for (let i = 0; i < Math.min(count, 5); i++) {
          const text = (await errors.nth(i).textContent() ?? '').trim();
          if (text) logger.warn(`  Validation error: ${text}`);
        }
        return true;
      }
    } catch {
      // Best effort
    }
    return false;
  }

  private async takeDebugScreenshot(label: string): Promise<void> {
    try {
      const dir = resolveFromRoot('data', 'screenshots');
      await mkdir(dir, { recursive: true });
      const ts = Date.now();
      const filename = `linkedin_${this.currentJobId}_${label}_${ts}.png`;
      const filePath = path.join(dir, filename);
      await this.page.screenshot({ path: filePath, fullPage: false });
      logger.debug(`Screenshot saved: ${filePath}`);
    } catch (err) {
      logger.debug(`Screenshot failed: ${err instanceof Error ? err.message : err}`);
    }
  }

  private async scrollModalContent(): Promise<void> {
    try {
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

  private async tryUploadResume(resumePath: string): Promise<void> {
    try {
      const modal = this.page.locator('[class*="artdeco-modal"], [role="dialog"]').first();
      const modalExists = await modal.count() > 0;
      const scope = modalExists ? modal : this.page;

      // Skip if a resume is already shown (LinkedIn displays filename when one is attached)
      const resumeLabel = scope.locator('[class*="jobs-document-upload"] span, [class*="resume"] span');
      const hasExisting = await resumeLabel.count() > 0;
      if (hasExisting) {
        const labelText = await resumeLabel.first().textContent().catch(() => '');
        if (labelText && labelText.length > 3 && !labelText.toLowerCase().includes('upload')) {
          logger.debug(`Resume already attached: "${labelText.trim().slice(0, 40)}"`);
          return;
        }
      }

      const fileInput = scope.locator('input[type="file"]').first();
      if (await fileInput.count() > 0) {
        await fileInput.setInputFiles(resumePath);
        logger.debug(`Uploaded resume: ${path.basename(resumePath)}`);
        await delay(1500);
      }
    } catch {
      // File input may not be visible or already has a file
    }
  }

  private async tryFillFields(): Promise<void> {
    try {
      const modal = this.page.locator('[class*="artdeco-modal"], [role="dialog"]').first();
      const modalExists = await modal.count() > 0;
      const scope = modalExists ? modal : this.page;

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
              logger.debug(`Dropdown "${labelText.slice(0, 40)}" -> "${matchOption.trim()}"`);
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
          logger.debug(`Text "${labelText.slice(0, 40)}" -> "${answer}"`);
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

        const isChecked = await fieldset.locator('input[type="radio"]:checked').count() > 0;
        if (isChecked) continue;

        const answer = this.matchRadio(legendText);
        if (answer) {
          const radioLabel = fieldset.locator('label').filter({ hasText: new RegExp(`^${answer}$`, 'i') }).first();
          if (await radioLabel.isVisible({ timeout: 500 }).catch(() => false)) {
            await radioLabel.scrollIntoViewIfNeeded();
            await radioLabel.click();
            logger.debug(`Radio "${legendText.slice(0, 40)}" -> "${answer}"`);
            await delay(400);
          }
        }
      }
    } catch (err) {
      logger.debug(`Radio selection error: ${err instanceof Error ? err.message : err}`);
    }
  }

  private async tryCheckBoxes(): Promise<void> {
    try {
      const modal = this.page.locator('[class*="artdeco-modal"], [role="dialog"]').first();
      const modalExists = await modal.count() > 0;
      const scope = modalExists ? modal : this.page;

      const checkboxes = scope.locator('input[type="checkbox"]');
      const count = await checkboxes.count();

      for (let i = 0; i < count; i++) {
        const checkbox = checkboxes.nth(i);
        const isChecked = await checkbox.isChecked().catch(() => false);
        if (isChecked) continue;

        // Find associated label text
        const cbId = await checkbox.getAttribute('id') ?? '';
        let labelText = '';
        if (cbId) {
          const escapedId = cbId.replace(/([^\w-])/g, '\\$1');
          labelText = (await scope.locator(`label[for="${escapedId}"]`).textContent().catch(() => '')) ?? '';
        }
        if (!labelText) {
          labelText = (await checkbox.locator('xpath=..').textContent().catch(() => '')) ?? '';
        }
        const labelLower = labelText.toLowerCase();

        // Check if this looks like a consent/agreement checkbox
        const shouldCheck = CHECKBOX_AUTO_CHECK.some(kw => labelLower.includes(kw)) || labelLower.length === 0;
        if (shouldCheck) {
          await checkbox.scrollIntoViewIfNeeded().catch(() => {});
          await checkbox.check().catch(() => {});
          logger.debug(`Checkbox checked: "${labelText.trim().slice(0, 40) || '(unlabeled)'}"`);
          await delay(300);
        }
      }
    } catch (err) {
      logger.debug(`Checkbox error: ${err instanceof Error ? err.message : err}`);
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
    const modalVisible = await this.page.locator('div[class*="artdeco-modal"], [role="dialog"]')
      .first().isVisible({ timeout: 1000 }).catch(() => false);
    return !modalVisible;
  }

  private async dismissModal(): Promise<void> {
    try {
      const closeBtn = this.page.locator('button[aria-label="Dismiss"]').first();
      if (await closeBtn.isVisible({ timeout: 1000 }).catch(() => false)) {
        await closeBtn.click();
        await delay(1000);
      }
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
