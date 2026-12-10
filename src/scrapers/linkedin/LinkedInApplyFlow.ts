// ABOUTME: Orchestrates LinkedIn Easy Apply with multi-step form handling.
// ABOUTME: Clicks through form pages, uploads resume, fills fields, submits. Reports failures.

import type { Page } from 'playwright';
import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import { logger } from '../../utils/logger.js';
import { delay } from '../../utils/rateLimit.js';
import { resolveFromRoot } from '../../utils/fileHelpers.js';
import { ExternalApplyFlow } from '../external/ExternalApplyFlow.js';
import type { ApplicantData } from '../external/types.js';
import { ApplicationStore } from '../../tracker/store.js';
import { ApplicationStatus } from '../../tracker/types.js';
import { loadConfig } from '../../config/configLoader.js';
import { env } from '../../utils/envLoader.js';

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
// For CTC fields, use numeric lakhs value — matchDropdown handles range matching
const DROPDOWN_ANSWERS: Record<string, string> = {
  'current ctc': '11',
  'current annual': '11',
  'expected ctc': '17',
  'expected annual': '17',
  'notice period': '30 to 60',
  'notice': '30 to 60',
  'degree': 'ug',
  'education': 'ug',
  'graduate': 'ug',
  'citizenship': 'citizen',
  'experience': '6',
  'total experience': '6',
  'proficiency': 'professional',
  'language': 'english',
  'fluency': 'professional',
};

// Keywords that signal a dropdown contains numeric salary ranges (Indian format)
const CTC_KEYWORDS = ['ctc', 'salary', 'annual', 'compensation', 'package'];

// Radio questions -> which option to click (Yes/No)
const RADIO_ANSWERS: Record<string, string> = {
  'have you personally': 'Yes',
  'do you have experience': 'Yes',
  'relocate': 'Yes',
  'willing to relocate': 'Yes',
  'legally authorized': 'Yes',
  'legally authorised': 'Yes',
  'authorized to work': 'Yes',
  'authorised to work': 'Yes',
  'work authorization': 'Yes',
  'worked with': 'No',
  'worked at': 'No',
  'sponsor': 'No',
  'visa': 'No',
  'disability': 'No',
  'veteran': 'No',
  'gender': 'Male',
  'commute': 'Yes',
  'commuting': 'Yes',
  'comfortable working': 'Yes',
  'onsite': 'Yes',
  'on-site': 'Yes',
  'background check': 'Yes',
  'drug test': 'Yes',
  'certif': 'Yes',
};

// Text input questions -> value to type
const TEXT_ANSWERS: Record<string, string> = {
  'current ctc': '11',
  'current salary': '1100000',
  'current fixed salary': '1100000',
  'current or most recent annual': '1100000',
  'recent annual total ctc': '1100000',
  'expected ctc': '17',
  'expected salary': '1700000',
  'salary expectations': '1700000',
  'salary expectation': '1700000',
  'expected annual total ctc': '1700000',
  'expected annual total': '1700000',
  'notice period': '60',
  'notice': '60',
  'how soon can you join': '60',
  'able to join': '60',
  'joining date': '60',
  'join in': '60',
  'specify in days': '60',
  'experience': '6',
  'total experience': '6',
  'year': '6',
  'city': env('USER_CITY') || 'Nagpur',
  'location': env('USER_CITY') || 'Nagpur',
  'phone': env('USER_PHONE'),
  'mobile': env('USER_PHONE'),
  'email': env('USER_EMAIL'),
  'linkedin': env('USER_LINKEDIN_URL').replace(/^https?:\/\//, ''),
  'website': env('USER_LINKEDIN_URL').replace(/^https?:\/\//, ''),
  'summary': 'Automation Test Engineer with 6+ years experience in Playwright, Selenium, TypeScript',
  'headline': 'Senior Test Automation Engineer',
  'address': (env('USER_CITY') || 'Nagpur') + ', Maharashtra',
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
  'automated test code': '72',
  'automation framework': '72',
  'calendar days': '60',
  'contractual notice': '60',
  'months of experience': '72',
  'months of professional': '72',
  'writing playwright': '48',
  'playwright automation': '48',
  'hands-on experience': '72',
  'cypress': '24',
  'manual testing': '72',
  'ci/cd': '48',
  'git': '72',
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
      // Check if already applied to this job (prevents duplicate submissions)
      const alreadyTracked = await this.isAlreadyApplied(jobId);
      if (alreadyTracked) {
        logger.info(`Job ${jobId}: already applied (tracked in store) — skipping.`);
        return { ...base, success: false, flowType: 'unknown', failReason: 'already_applied' };
      }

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
          logger.info(`Job ${jobId}: no Easy Apply — trying external apply flow...`);
          const externalResult = await this.handleExternalApply(
            applyBtn, jobId, title, company, jobUrl, resumePath, dryRun,
          );
          return externalResult;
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
      await Promise.all([
        easyApplyBtn.click(),
        this.page.waitForTimeout(3000 + Math.random() * 2000),
      ]).catch(() => {});
      await delay(1000);

      // Verify modal appeared
      const modalLocator = await this.findModal();
      if (!modalLocator) {
        logger.warn(`Job ${jobId}: Easy Apply modal did not appear after click.`);
        await this.takeDebugScreenshot('no_modal');
        return { ...base, success: false, flowType: 'easy_apply', failReason: 'no_modal' };
      }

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
    const maxSteps = 15;
    let stuckCount = 0;

    for (let step = 0; step < maxSteps; step++) {
      await delay(1500 + Math.random() * 1000);

      await this.scrollModalContent();
      await this.tryUploadResume(resumePath);
      await this.logFormState(step);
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
      if (advanced === 'advanced') {
        stuckCount = 0;
        continue;
      }
      if (advanced === 'submitted') return true;
      if (advanced === 'stuck') {
        stuckCount++;
        if (stuckCount >= 3) {
          logger.warn(`Form stuck for ${stuckCount} consecutive attempts — giving up.`);
          break;
        }
        continue;
      }

      // No button found — check if modal closed (success) or stuck
      const modalGone = await this.isModalClosed();
      if (modalGone) {
        logger.debug('Modal closed — application may have been submitted.');
        return true;
      }

      logger.debug(`Step ${step + 1}: no actionable button. Trying to close.`);
      break;
    }

    await this.takeDebugScreenshot('stuck_form');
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
        const modal = document.querySelector('[role="dialog"]')
          ?? document.querySelector('[class*="artdeco-modal"]')
          ?? document.querySelector('[class*="jobs-easy-apply"]')
          ?? document.querySelector('[class*="easy-apply"]')
          ?? document.querySelector('.artdeco-modal-overlay .artdeco-modal');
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

  private async findModal(): Promise<ReturnType<Page['locator']> | null> {
    const selectors = [
      '[role="dialog"]',
      '[class*="artdeco-modal"]',
      '[class*="jobs-easy-apply-modal"]',
      '[class*="jobs-easy-apply"]',
      '[class*="easy-apply"]',
      '.artdeco-modal-overlay .artdeco-modal',
    ];
    for (const sel of selectors) {
      const loc = this.page.locator(sel).first();
      if (await loc.isVisible({ timeout: 1000 }).catch(() => false)) {
        logger.debug(`Modal found with selector: ${sel}`);
        return loc;
      }
    }
    // Fallback: find the "Apply to" header and walk up to find the topmost positioned container
    const applyHeader = this.page.locator('h2, h3').filter({ hasText: /Apply to/i }).first();
    if (await applyHeader.isVisible({ timeout: 1000 }).catch(() => false)) {
      // Walk up to the first ancestor that looks like a modal overlay
      const container = applyHeader.locator('xpath=ancestor::div[last()-1]');
      if (await container.isVisible({ timeout: 500 }).catch(() => false)) {
        logger.debug('Modal found via "Apply to" header ancestor');
        return container;
      }
    }
    return null;
  }

  private getModalScope(): ReturnType<Page['locator']> {
    // Broad selector — tries all known modal patterns; falls back to page
    return this.page.locator('[role="dialog"], [class*="artdeco-modal"], [class*="jobs-easy-apply"], [class*="easy-apply"]').first();
  }

  private async getModalScopeResolved(): Promise<ReturnType<Page['locator']>> {
    const standard = this.getModalScope();
    if (await standard.isVisible({ timeout: 500 }).catch(() => false)) return standard;

    // Fallback: use the "Apply to" header's outermost div ancestor
    const applyHeader = this.page.locator('h2, h3').filter({ hasText: /Apply to/i }).first();
    if (await applyHeader.isVisible({ timeout: 500 }).catch(() => false)) {
      const container = applyHeader.locator('xpath=ancestor::div[last()-1]');
      if (await container.isVisible({ timeout: 500 }).catch(() => false)) return container;
    }
    return this.page.locator('body');
  }

  private async logFormState(step: number): Promise<void> {
    try {
      const state = await this.page.evaluate(() => {
        // Find modal using same fallback strategy as findModal
        let modal: Element | null = document.querySelector('[role="dialog"]')
          ?? document.querySelector('[class*="artdeco-modal"]')
          ?? document.querySelector('[class*="jobs-easy-apply"]')
          ?? document.querySelector('[class*="easy-apply"]');
        if (!modal) {
          // Fallback: find the "Apply to" header ancestor
          const headers = document.querySelectorAll('h2, h3');
          for (const h of Array.from(headers)) {
            if (/Apply to/i.test(h.textContent ?? '')) {
              modal = h.closest('div[class]') ?? h.parentElement;
              break;
            }
          }
        }
        if (!modal) modal = document.body;

        const textInputs = Array.from(modal.querySelectorAll('input[type="text"], input[type="number"], input:not([type]):not([type="hidden"]):not([type="radio"]):not([type="checkbox"]):not([type="file"]), textarea')).map(i => {
          const inp = i as HTMLInputElement;
          const ariaLabel = inp.getAttribute('aria-label')?.slice(0, 30) ?? '';
          const label = inp.id ? document.querySelector(`label[for="${CSS.escape(inp.id)}"]`)?.textContent?.trim().slice(0, 30) : '';
          return `${label || ariaLabel || inp.id || '?'}=${inp.value ? '"' + inp.value.slice(0, 15) + '"' : 'empty'}`;
        });
        const selects = Array.from(modal.querySelectorAll('select')).length;
        const radios = [...new Set(Array.from(modal.querySelectorAll('input[type="radio"]')).map(r => r.getAttribute('name')))].length;
        const checkboxes = modal.querySelectorAll('input[type="checkbox"]').length;
        const errors = modal.querySelectorAll('[class*="error"], [class*="invalid"]').length;
        return `Text:[${textInputs.join(',')}] Selects:${selects} Radios:${radios} CB:${checkboxes} Errors:${errors}`;
      });
      logger.debug(`Step ${step + 1} form: ${state}`);
    } catch {
      // Best effort
    }
  }

  private async tryUploadResume(resumePath: string): Promise<void> {
    try {
      const scope = await this.getModalScopeResolved();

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
      const scope = await this.getModalScopeResolved();

      // Strategy 1: label[for] association (standard HTML)
      const labels = scope.locator('label');
      const labelCount = await labels.count();

      for (let i = 0; i < labelCount; i++) {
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

        if (tagName === 'SELECT') {
          const currentVal = await input.inputValue().catch(() => '');
          if (currentVal && currentVal !== '' && !currentVal.includes('Select')) continue;

          const answer = this.matchDropdown(labelText);
          if (answer) {
            const options = await input.locator('option').allTextContents();
            const matchOption = this.findBestOption(options, answer, labelText);
            if (matchOption) {
              await input.selectOption({ label: matchOption.trim() });
              logger.debug(`Dropdown "${labelText.slice(0, 40)}" -> "${matchOption.trim()}"`);
              await delay(500);
            } else {
              logger.debug(`Dropdown "${labelText.slice(0, 40)}": no option matches "${answer}" in [${options.slice(0, 5).join(', ')}]`);
            }
          }
          continue;
        }

        if (inputType === 'file' || inputType === 'checkbox' || inputType === 'radio') continue;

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

      // Strategy 2: find inputs via aria-label or nearby question text (LinkedIn often skips label[for])
      const inputs = scope.locator('input[type="text"], input[type="number"], input:not([type]):not([type="hidden"]):not([type="radio"]):not([type="checkbox"]):not([type="file"]), textarea');
      const inputCount = await inputs.count();

      for (let i = 0; i < inputCount; i++) {
        const input = inputs.nth(i);
        const currentValue = await input.inputValue().catch(() => '');
        if (currentValue && currentValue.length > 0) continue;

        // Check if already handled by Strategy 1 (has a label[for])
        const inputId = await input.getAttribute('id').catch(() => '') ?? '';
        if (inputId) {
          const hasLabel = await this.page.locator(`label[for="${inputId.replace(/([^\w-])/g, '\\$1')}"]`).count() > 0;
          if (hasLabel) continue;
        }

        // Try aria-label
        let questionText = (await input.getAttribute('aria-label').catch(() => '') ?? '').toLowerCase().trim();

        // Try placeholder
        if (!questionText) {
          questionText = (await input.getAttribute('placeholder').catch(() => '') ?? '').toLowerCase().trim();
        }

        // Walk up to find nearby question text (p, span, label preceding the input container)
        if (!questionText) {
          questionText = await input.evaluate((el) => {
            let container: Element | null = el;
            for (let d = 0; d < 5 && container; d++) {
              const prevSib = container.previousElementSibling;
              if (prevSib) {
                const text = prevSib.textContent?.trim();
                if (text && text.length > 3 && text.length < 300) return text;
              }
              container = container.parentElement;
            }
            return '';
          });
          questionText = questionText.toLowerCase().trim();
        }

        if (!questionText) continue;

        const answer = this.matchText(questionText);
        if (answer) {
          await input.scrollIntoViewIfNeeded();
          await input.fill(answer);
          logger.debug(`Text (aria) "${questionText.slice(0, 40)}" -> "${answer}"`);
          await delay(300);
        } else {
          logger.debug(`Text (aria) "${questionText.slice(0, 40)}": no keyword match`);
        }
      }
    } catch (err) {
      logger.debug(`Field filling error: ${err instanceof Error ? err.message : err}`);
    }
  }

  private async trySelectRadios(): Promise<void> {
    try {
      const scope = await this.getModalScopeResolved();

      // Strategy 1: fieldset-based groups (standard HTML)
      const fieldsets = scope.locator('fieldset');
      const fsCount = await fieldsets.count();
      for (let i = 0; i < fsCount; i++) {
        const fieldset = fieldsets.nth(i);
        if (await fieldset.locator('input[type="radio"]').count() === 0) continue;
        if (await fieldset.locator('input[type="radio"]:checked').count() > 0) continue;

        let legendText = '';
        const legendEl = fieldset.locator('legend, span').first();
        legendText = (await legendEl.textContent({ timeout: 2000 }).catch(() => '') ?? '').toLowerCase().trim();

        // Fallback: use aria-label from the first radio
        if (!legendText) {
          const ariaLabel = await fieldset.locator('input[type="radio"]').first().getAttribute('aria-label').catch(() => '') ?? '';
          legendText = ariaLabel.toLowerCase().trim();
        }
        if (!legendText) continue;

        const answer = this.matchRadio(legendText);
        await this.clickRadioInContainer(fieldset, answer ?? 'Yes', legendText);
        if (!answer) {
          logger.debug(`Radio "${legendText.slice(0, 40)}": no keyword match (fieldset), defaulting to "Yes"`);
        }
      }

      // Strategy 2: group radios by name attribute (LinkedIn often uses divs, not fieldsets)
      const radioGroups = await this.page.evaluate(() => {
        const modal = document.querySelector('[role="dialog"]')
          ?? document.querySelector('[class*="artdeco-modal"]')
          ?? document.querySelector('[class*="jobs-easy-apply"]')
          ?? document.querySelector('[class*="easy-apply"]');
        const root = modal ?? document;
        const radios = Array.from(root.querySelectorAll('input[type="radio"]'));
        const names = new Set(radios.map(r => r.getAttribute('name')).filter(Boolean));
        return Array.from(names) as string[];
      });

      for (const groupName of radioGroups) {
        const escapedName = groupName.replace(/([^\w-])/g, '\\$1');
        const firstRadio = scope.locator(`input[type="radio"][name="${escapedName}"]`).first();
        const isChecked = await scope.locator(`input[type="radio"][name="${escapedName}"]:checked`).count() > 0;
        if (isChecked) continue;

        // Walk up from the first radio to find the question text
        const questionText = await firstRadio.evaluate((el) => {
          let container = el.parentElement;
          for (let depth = 0; depth < 6 && container; depth++) {
            const legend = container.querySelector('legend');
            if (legend) return legend.textContent ?? '';
            const span = container.querySelector('span[class*="label"], span[class*="question"]');
            if (span) return span.textContent ?? '';
            // LinkedIn wraps radio groups in a div with a preceding label/span
            const prevSib = container.previousElementSibling;
            if (prevSib && (prevSib.tagName === 'SPAN' || prevSib.tagName === 'LABEL')) {
              return prevSib.textContent ?? '';
            }
            // Check for any heading-like text in the container's first text node
            if (container.children.length > 1) {
              const firstChild = container.children[0];
              if (firstChild && firstChild.tagName !== 'INPUT' && firstChild.textContent) {
                const text = firstChild.textContent.trim();
                if (text.length > 5 && text.length < 200) return text;
              }
            }
            container = container.parentElement;
          }
          return '';
        });

        let questionLower = questionText.toLowerCase().trim();

        // Fallback: use aria-label from the first radio if no question text found via DOM walk
        if (!questionLower) {
          const ariaLabel = await firstRadio.getAttribute('aria-label').catch(() => '') ?? '';
          questionLower = ariaLabel.toLowerCase().trim();
        }
        if (!questionLower) continue;

        const answer = this.matchRadio(questionLower);
        if (answer) {
          const groupContainer = scope.locator(`input[type="radio"][name="${escapedName}"]`).first().locator('xpath=ancestor::*[.//input[@type="radio"]][last()]');
          await this.clickRadioInContainer(groupContainer.first(), answer, questionLower);
        } else {
          // Default to "Yes" for unmatched questions — most LinkedIn radio questions are eligibility checks
          logger.debug(`Radio "${questionLower.slice(0, 40)}": no keyword match, defaulting to "Yes"`);
          const groupContainer = scope.locator(`input[type="radio"][name="${escapedName}"]`).first().locator('xpath=ancestor::*[.//input[@type="radio"]][last()]');
          await this.clickRadioInContainer(groupContainer.first(), 'Yes', questionLower);
        }
      }
    } catch (err) {
      logger.debug(`Radio selection error: ${err instanceof Error ? err.message : err}`);
    }
  }

  private async clickRadioInContainer(container: ReturnType<Page['locator']>, answer: string, questionText: string): Promise<void> {
    const radios = container.locator('input[type="radio"]');
    const count = await radios.count();
    const answerLower = answer.toLowerCase();

    // Gather all radio info in one evaluate call to avoid multiple slow Playwright round-trips
    const radioInfos = await container.evaluate((root) => {
      const inputs = Array.from(root.querySelectorAll('input[type="radio"]')) as HTMLInputElement[];
      return inputs.map((el) => {
        const id = el.id || '';
        const name = el.name || '';
        const value = el.value || '';

        // Try label[for] text
        let labelFor = '';
        if (id) {
          const lbl = document.querySelector(`label[for="${CSS.escape(id)}"]`);
          if (lbl?.textContent?.trim()) labelFor = lbl.textContent.trim();
        }

        // LinkedIn-specific: option text is in a <p> inside a sibling div of the radio's parent.
        // Structure: div.makke0 > [input + label] sits next to div.makke6 > p containing "Yes"/"No"
        // Both are children of div.makg4m (the option wrapper).
        let optionText = '';
        const radioParent = el.parentElement;
        const optionWrapper = radioParent?.parentElement;
        if (optionWrapper) {
          const p = optionWrapper.querySelector('p');
          if (p?.textContent?.trim()) optionText = p.textContent.trim();
        }

        // Fallback: wrapping label text
        let parentLabel = '';
        const closestLabel = el.closest('label');
        if (closestLabel?.textContent?.trim()) parentLabel = closestLabel.textContent.trim();

        // Fallback: sibling text (span, label next to the input)
        let siblingText = '';
        let sib = el.nextElementSibling;
        for (let d = 0; d < 3 && sib; d++) {
          const t = sib.textContent?.trim();
          if (t && t.length > 0 && t.length < 100) { siblingText = t; break; }
          sib = sib.nextElementSibling;
        }

        // Fallback: parent's sibling text
        let parentSiblingText = '';
        if (radioParent) {
          let pSib = radioParent.nextElementSibling;
          for (let d = 0; d < 3 && pSib; d++) {
            const t = pSib.textContent?.trim();
            if (t && t.length > 0 && t.length < 100) { parentSiblingText = t; break; }
            pSib = pSib.nextElementSibling;
          }
        }

        return { id, name, value, labelFor, optionText, parentLabel, siblingText, parentSiblingText };
      });
    });

    for (let i = 0; i < radioInfos.length; i++) {
      const info = radioInfos[i];
      // Build a combined label from all sources, in priority order
      const candidates = [
        info.optionText,
        info.labelFor,
        info.siblingText,
        info.parentSiblingText,
        info.parentLabel,
        info.value,
      ].filter(Boolean);

      const matched = candidates.some(c => c.toLowerCase().includes(answerLower));
      if (!matched) continue;

      // Found matching radio — click via multiple strategies
      const radio = radios.nth(i);
      await radio.scrollIntoViewIfNeeded().catch(() => {});

      // Strategy 1: click the label element (works even with empty text via for= attribute)
      if (info.id) {
        const escapedId = info.id.replace(/([^\w-])/g, '\\$1');
        const label = this.page.locator(`label[for="${escapedId}"]`).first();
        if (await label.isVisible({ timeout: 500 }).catch(() => false)) {
          await label.click();
          await delay(300);
          if (await radio.isChecked().catch(() => false)) {
            logger.debug(`Radio "${questionText.slice(0, 40)}" -> "${answer}" (label click)`);
            return;
          }
        }
      }

      // Strategy 2: click the option wrapper (the grandparent div containing the <p> text)
      const optionWrapper = radio.locator('xpath=../..').first();
      await optionWrapper.click({ force: true }).catch(() => {});
      await delay(300);
      if (await radio.isChecked().catch(() => false)) {
        logger.debug(`Radio "${questionText.slice(0, 40)}" -> "${answer}" (wrapper click)`);
        return;
      }

      // Strategy 3: force-click the input
      await radio.click({ force: true }).catch(() => {});
      await delay(300);
      if (await radio.isChecked().catch(() => false)) {
        logger.debug(`Radio "${questionText.slice(0, 40)}" -> "${answer}" (force click)`);
        return;
      }

      // Strategy 4: evaluate to set checked + dispatch events
      await radio.evaluate((el) => {
        (el as HTMLInputElement).checked = true;
        el.dispatchEvent(new Event('change', { bubbles: true }));
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      await delay(300);
      logger.debug(`Radio "${questionText.slice(0, 40)}" -> "${answer}" (evaluate)`);
      return;
    }

    const debugParts = radioInfos.map(info => {
      const sources = [info.optionText, info.labelFor, info.siblingText, info.parentSiblingText, info.value].filter(Boolean);
      return `opt="${info.optionText}" [${sources.map(s => s.slice(0, 20)).join(',')}]`;
    });
    logger.debug(`Radio "${questionText.slice(0, 40)}": no match for "${answer}". ${debugParts.join(' | ')}`);
  }

  private async tryCheckBoxes(): Promise<void> {
    try {
      const scope = await this.getModalScopeResolved();

      const checkboxes = scope.locator('input[type="checkbox"]');
      const count = await checkboxes.count();

      for (let i = 0; i < count; i++) {
        const checkbox = checkboxes.nth(i);
        const isChecked = await checkbox.isChecked().catch(() => false);
        if (isChecked) continue;

        // Gather label text from multiple sources
        const labelText = await checkbox.evaluate((el) => {
          const id = el.id;
          // Source 1: label[for=id]
          if (id) {
            const label = document.querySelector(`label[for="${CSS.escape(id)}"]`);
            if (label?.textContent?.trim()) return label.textContent.trim();
          }
          // Source 2: wrapping label element
          const parentLabel = el.closest('label');
          if (parentLabel?.textContent?.trim()) return parentLabel.textContent.trim();
          // Source 3: adjacent sibling text (span, label)
          const next = el.nextElementSibling;
          if (next?.textContent?.trim()) return next.textContent.trim();
          // Source 4: parent container text (minus the checkbox itself)
          const parent = el.parentElement;
          if (parent) {
            const clone = parent.cloneNode(true) as HTMLElement;
            clone.querySelectorAll('input').forEach(inp => inp.remove());
            const text = clone.textContent?.trim();
            if (text) return text;
          }
          // Source 5: walk up to find any descriptive text
          let container = el.parentElement?.parentElement;
          for (let depth = 0; depth < 3 && container; depth++) {
            const spans = container.querySelectorAll('span, p');
            for (const span of Array.from(spans)) {
              const t = span.textContent?.trim();
              if (t && t.length > 2 && t.length < 200) return t;
            }
            container = container.parentElement;
          }
          return '';
        });

        const labelLower = labelText.toLowerCase();

        const shouldCheck = CHECKBOX_AUTO_CHECK.some(kw => labelLower.includes(kw)) || labelLower.length === 0;
        if (shouldCheck) {
          await checkbox.scrollIntoViewIfNeeded().catch(() => {});
          // Use click on the label or checkbox — check() can fail if the input is hidden
          try {
            await checkbox.check({ force: true });
          } catch {
            await checkbox.click({ force: true }).catch(() => {});
          }
          logger.debug(`Checkbox checked: "${labelText.slice(0, 40) || '(unlabeled)'}"`);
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

  private findBestOption(options: string[], answer: string, labelText: string): string | null {
    // Direct partial match first
    const directMatch = options.find(o => o.toLowerCase().includes(answer.toLowerCase()));
    if (directMatch) return directMatch;

    // For CTC/salary fields with numeric answers, try range matching
    const isCTC = CTC_KEYWORDS.some(kw => labelText.includes(kw));
    const targetLakhs = parseFloat(answer);
    if (!isCTC || isNaN(targetLakhs)) return null;

    const targetRupees = targetLakhs * 100000;
    for (const option of options) {
      // Parse Indian format ranges: "15,00,000 to 20,00,000" or "15,00,000 - 20,00,000"
      const nums = option.replace(/,/g, '').match(/(\d+)/g);
      if (!nums || nums.length < 2) continue;
      const low = parseInt(nums[0], 10);
      const high = parseInt(nums[1], 10);
      if (low <= targetRupees && targetRupees <= high) {
        return option;
      }
    }

    // If no range contains the target exactly, pick the closest range
    let bestOption: string | null = null;
    let bestDistance = Infinity;
    for (const option of options) {
      const nums = option.replace(/,/g, '').match(/(\d+)/g);
      if (!nums || nums.length < 1) continue;
      const optVal = parseInt(nums[0], 10);
      if (optVal === 0 || isNaN(optVal)) continue;
      const dist = Math.abs(optVal - targetRupees);
      if (dist < bestDistance) {
        bestDistance = dist;
        bestOption = option;
      }
    }
    return bestOption;
  }

  private matchRadio(questionText: string): string | null {
    for (const [keyword, answer] of Object.entries(RADIO_ANSWERS)) {
      if (questionText.includes(keyword)) return answer;
    }
    return null;
  }

  private matchText(labelText: string): string | null {
    // Sort by keyword length descending so more specific matches win
    const sorted = Object.entries(TEXT_ANSWERS).sort((a, b) => b[0].length - a[0].length);
    for (const [keyword, answer] of sorted) {
      if (labelText.includes(keyword)) return answer;
    }
    return null;
  }

  private async isAlreadyApplied(jobId: string): Promise<boolean> {
    try {
      const config = await loadConfig();
      const store = new ApplicationStore(resolveFromRoot(config.paths.applicationsDb));
      await store.load();
      const record = await store.findByJobId(jobId);
      return record?.status === ApplicationStatus.APPLIED;
    } catch {
      return false;
    }
  }

  private async trackApplication(jobId: string, flowType: string, resumePath: string): Promise<void> {
    try {
      const config = await loadConfig();
      const store = new ApplicationStore(resolveFromRoot(config.paths.applicationsDb));
      await store.load();
      const existing = await store.findByJobId(jobId);
      if (existing) {
        await store.update(existing.id, {
          status: ApplicationStatus.APPLIED,
          appliedAt: new Date().toISOString(),
          applyFlowType: flowType,
          resumeUsed: resumePath,
        });
      } else {
        await store.add({
          jobId,
          source: 'linkedin',
          status: ApplicationStatus.APPLIED,
          appliedAt: new Date().toISOString(),
          applyFlowType: flowType,
          resumeUsed: resumePath,
        });
      }
    } catch (err) {
      logger.debug(`Failed to track application: ${err instanceof Error ? err.message : err}`);
    }
  }

  private async handleExternalApply(
    applyBtn: ReturnType<Page['locator']>,
    jobId: string,
    title: string,
    company: string,
    jobUrl: string,
    resumePath: string,
    dryRun: boolean,
  ): Promise<LinkedInApplyResult> {
    const base = { jobId, title, company, url: jobUrl };

    try {
      const context = this.page.context();
      const externalFlow = new ExternalApplyFlow(context, this.getApplicantData());
      const result = await externalFlow.apply(applyBtn, jobId, resumePath, dryRun);

      if (result.success) {
        logger.success(`Job ${jobId}: external apply submitted (${result.platform})`);
        await this.trackApplication(jobId, 'external', resumePath);
        return { ...base, success: true, flowType: 'external' };
      }

      logger.warn(`Job ${jobId}: external apply failed — ${result.error ?? 'unknown'}`);
      return {
        ...base,
        success: false,
        flowType: 'external',
        failReason: 'external_form_error',
        error: result.error,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logger.error(`Job ${jobId}: external apply exception — ${message}`);
      return { ...base, success: false, flowType: 'external', failReason: 'external_error', error: message };
    }
  }

  private getApplicantData(): ApplicantData {
    return {
      firstName: env('USER_FIRST_NAME') || 'Gajanan',
      lastName: env('USER_LAST_NAME') || 'Bankar',
      email: TEXT_ANSWERS['email'],
      phone: TEXT_ANSWERS['phone'],
      city: TEXT_ANSWERS['city'],
      linkedinUrl: 'https://' + TEXT_ANSWERS['linkedin'],
      currentCTC: TEXT_ANSWERS['current ctc'],
      expectedCTC: TEXT_ANSWERS['expected ctc'],
      noticePeriod: TEXT_ANSWERS['notice period'],
      experience: TEXT_ANSWERS['experience'],
      summary: TEXT_ANSWERS['summary'],
    };
  }

  private async isModalClosed(): Promise<boolean> {
    const standardVisible = await this.getModalScope()
      .isVisible({ timeout: 1000 }).catch(() => false);
    if (standardVisible) return false;
    // Also check for "Apply to" header which may be in a non-standard modal
    const headerVisible = await this.page.locator('h2, h3').filter({ hasText: /Apply to/i })
      .first().isVisible({ timeout: 500 }).catch(() => false);
    return !headerVisible;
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
