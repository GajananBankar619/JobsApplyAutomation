// ABOUTME: Orchestrates the Naukri auto-apply process across different apply flows.
// ABOUTME: Handles Easy Apply, chatbot questionnaires, and detects external redirects.

import type { ElementHandle, Page } from 'playwright';
import { NAUKRI_SELECTORS } from './selectors.js';
import { retryAction } from '../../browser/retryHelper.js';
import { logger } from '../../utils/logger.js';
import { delay } from '../../utils/rateLimit.js';

export enum ApplyFlowType {
  EASY_APPLY = 'easy_apply',
  CHATBOT_QUESTIONNAIRE = 'chatbot',
  EXTERNAL_REDIRECT = 'external',
}

export interface ApplyResult {
  success: boolean;
  flowType: ApplyFlowType;
  jobId: string;
  error?: string;
  skipped?: boolean;
  skipReason?: string;
}

export interface ApplyOptions {
  dryRun: boolean;
  resumePath?: string;
  maxApplications: number;
  delayBetweenAppsMs: number;
}

export class NaukriApplyFlow {
  private originalHost: string = '';

  constructor(
    private page: Page,
    private questionnairePatterns: Record<string, string>,
  ) {}

  async apply(jobUrl: string, jobId: string, options: ApplyOptions): Promise<ApplyResult> {
    try {
      logger.info(`Navigating to job ${jobId}...`);
      await this.page.goto(jobUrl, { waitUntil: 'domcontentloaded', timeout: 30_000 });
      this.originalHost = new URL(jobUrl).hostname;

      // Wait for SPA to render
      for (let tick = 0; tick < 10; tick++) {
        await delay(1500);
        const bodyLen = await this.page.locator('body').evaluate(el => (el as HTMLElement).innerText?.length ?? 0);
        if (bodyLen > 500) break;
      }
      await delay(500 + Math.random() * 1000);

      const alreadyApplied = await this.checkAlreadyApplied();
      if (alreadyApplied) {
        logger.warn(`Job ${jobId}: already applied — skipping.`);
        return { success: false, flowType: ApplyFlowType.EASY_APPLY, jobId, skipped: true, skipReason: 'already_applied' };
      }

      const applyButton = await this.findApplyButton();
      if (!applyButton) {
        logger.warn(`Job ${jobId}: apply button not found — skipping.`);
        return { success: false, flowType: ApplyFlowType.EASY_APPLY, jobId, skipped: true, skipReason: 'no_apply_button' };
      }

      if (options.dryRun) {
        logger.info(`[DRY RUN] Would click apply for job ${jobId}.`);
        const flowType = ApplyFlowType.EASY_APPLY;
        return { success: true, flowType, jobId };
      }

      logger.info(`Clicking apply for job ${jobId}...`);
      await applyButton.click();
      await delay(2000 + Math.random() * 1000);

      const flowType = await this.detectFlowType();
      logger.info(`Detected apply flow: ${flowType}`);

      if (flowType === ApplyFlowType.EXTERNAL_REDIRECT) {
        logger.warn(`Job ${jobId}: external redirect — skipping.`);
        return { success: false, flowType, jobId, skipped: true, skipReason: 'external_redirect' };
      }

      if (flowType === ApplyFlowType.CHATBOT_QUESTIONNAIRE) {
        await this.applyChatbot(options.resumePath);
      } else {
        await this.applyEasy(options.resumePath);
      }

      const succeeded = await this.verifySuccess();
      if (succeeded) {
        logger.success(`Job ${jobId}: application submitted.`);
      } else {
        logger.warn(`Job ${jobId}: could not confirm submission — marking as applied anyway.`);
      }

      return { success: true, flowType, jobId };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logger.error(`Job ${jobId}: apply failed — ${message}`);
      return { success: false, flowType: ApplyFlowType.EASY_APPLY, jobId, error: message };
    }
  }

  private async checkAlreadyApplied(): Promise<boolean> {
    try {
      const already = await this.page.locator('body').evaluate(el =>
        (el as HTMLElement).innerText?.includes('Already Applied') || el.querySelector('[class*="already"]') !== null
      );
      return already;
    } catch {
      return false;
    }
  }

  private async findApplyButton(): Promise<ElementHandle | null> {
    // Check for external company-site button first
    const companyBtn = await this.page.$(NAUKRI_SELECTORS.apply.companySiteButton);
    if (companyBtn && await companyBtn.isVisible().catch(() => false)) {
      logger.debug('Found company-site apply button — this is an external redirect.');
      return null;
    }

    // Look for direct apply button
    const directBtn = await this.page.$(NAUKRI_SELECTORS.apply.directApplyButton);
    if (directBtn && await directBtn.isVisible().catch(() => false)) {
      return directBtn;
    }

    return null;
  }

  private async detectFlowType(): Promise<ApplyFlowType> {
    try {
      const currentHost = new URL(this.page.url()).hostname;
      if (currentHost !== this.originalHost && !currentHost.includes('naukri')) {
        return ApplyFlowType.EXTERNAL_REDIRECT;
      }
    } catch { /* URL parse failure — keep going */ }

    try {
      const modal = await this.page.$(NAUKRI_SELECTORS.apply.chatbotModal);
      if (modal && await modal.isVisible()) {
        return ApplyFlowType.CHATBOT_QUESTIONNAIRE;
      }
    } catch { /* not a chatbot flow */ }

    return ApplyFlowType.EASY_APPLY;
  }

  private async applyEasy(resumePath?: string): Promise<void> {
    logger.debug('Executing Easy Apply flow...');

    if (resumePath) {
      await this.uploadResume(resumePath);
    }

    await delay(1000 + Math.random() * 1000);

    const submitBtn = await this.page.$(NAUKRI_SELECTORS.apply.submitButton);
    if (submitBtn && await submitBtn.isVisible()) {
      logger.debug('Clicking submit button...');
      await submitBtn.click();
      await delay(2000);
    }
  }

  private async applyChatbot(resumePath?: string): Promise<void> {
    logger.debug('Executing chatbot questionnaire flow...');
    const maxSteps = 15;

    for (let step = 0; step < maxSteps; step++) {
      await delay(1000 + Math.random() * 500);

      await this.fillVisibleFields();

      if (resumePath) {
        await this.uploadResume(resumePath);
      }

      const nextBtn = await this.findNextOrSubmitButton();
      if (!nextBtn) {
        logger.debug(`Step ${step + 1}: no next/submit button found — flow may be done.`);
        break;
      }

      const buttonText = (await nextBtn.textContent())?.trim().toLowerCase() ?? '';
      logger.debug(`Step ${step + 1}: clicking "${buttonText}"...`);
      await nextBtn.click();
      await delay(1500 + Math.random() * 1000);

      if (buttonText.includes('submit') || buttonText.includes('apply')) {
        logger.debug('Submit button clicked — ending chatbot flow.');
        break;
      }

      const done = await this.verifySuccess();
      if (done) break;
    }
  }

  private async fillVisibleFields(): Promise<void> {
    await this.fillTextFields();
    await this.fillRadioFields();
    await this.fillDropdownFields();
  }

  private async fillTextFields(): Promise<void> {
    const inputs = await this.page.$$(NAUKRI_SELECTORS.apply.textInput);
    for (const input of inputs) {
      try {
        if (!(await input.isVisible())) continue;
        const currentValue = await input.inputValue();
        if (currentValue.trim()) continue;

        const label = await this.findFieldLabel(input);
        if (!label) continue;

        const answer = this.matchQuestionAnswer(label);
        if (answer) {
          logger.debug(`Filling text field "${label}" with "${answer}"`);
          await input.fill(answer);
          await delay(300 + Math.random() * 300);
        } else {
          logger.warn(`No answer configured for question: "${label}"`);
        }
      } catch (err) {
        logger.debug(`Error filling text field: ${err instanceof Error ? err.message : err}`);
      }
    }
  }

  private async fillRadioFields(): Promise<void> {
    const radios = await this.page.$$(NAUKRI_SELECTORS.apply.radioOption);
    const processed = new Set<string>();

    for (const radio of radios) {
      try {
        if (!(await radio.isVisible())) continue;
        const name = await radio.getAttribute('name');
        if (!name || processed.has(name)) continue;
        processed.add(name);

        const groupLabel = await this.findRadioGroupLabel(radio);
        if (!groupLabel) continue;

        const answer = this.matchQuestionAnswer(groupLabel);
        if (!answer) {
          logger.warn(`No answer for radio group: "${groupLabel}"`);
          continue;
        }

        const allInGroup = await this.page.$$(`input[type="radio"][name="${name}"]`);
        for (const option of allInGroup) {
          const parent = await option.evaluateHandle(el => el.parentElement);
          const parentText = await parent.evaluate(el => (el as HTMLElement).textContent ?? '');
          if (parentText.toLowerCase().includes(answer.toLowerCase())) {
            logger.debug(`Selecting radio "${parentText.trim()}" for "${groupLabel}"`);
            await option.click();
            await delay(300);
            break;
          }
        }
      } catch (err) {
        logger.debug(`Error filling radio: ${err instanceof Error ? err.message : err}`);
      }
    }
  }

  private async fillDropdownFields(): Promise<void> {
    const selects = await this.page.$$(NAUKRI_SELECTORS.apply.dropdownSelect);
    for (const select of selects) {
      try {
        if (!(await select.isVisible())) continue;

        const label = await this.findFieldLabel(select);
        if (!label) continue;

        const answer = this.matchQuestionAnswer(label);
        if (!answer) {
          logger.warn(`No answer for dropdown: "${label}"`);
          continue;
        }

        const options = await select.$$('option');
        for (const opt of options) {
          const text = (await opt.textContent())?.trim() ?? '';
          if (text.toLowerCase().includes(answer.toLowerCase())) {
            const value = await opt.getAttribute('value');
            if (value !== null) {
              logger.debug(`Selecting dropdown option "${text}" for "${label}"`);
              await select.selectOption(value);
              await delay(300);
            }
            break;
          }
        }
      } catch (err) {
        logger.debug(`Error filling dropdown: ${err instanceof Error ? err.message : err}`);
      }
    }
  }

  private async uploadResume(resumePath: string): Promise<void> {
    try {
      const fileInput = await this.page.$(NAUKRI_SELECTORS.apply.uploadResumeInput);
      if (fileInput) {
        logger.debug(`Uploading resume: ${resumePath}`);
        await fileInput.setInputFiles(resumePath);
        await delay(1500);
      }
    } catch (err) {
      logger.debug(`Resume upload skipped: ${err instanceof Error ? err.message : err}`);
    }
  }

  private async findNextOrSubmitButton(): Promise<ElementHandle | null> {
    const nextSelectors = NAUKRI_SELECTORS.apply.nextButton.split(', ');
    const submitSelectors = NAUKRI_SELECTORS.apply.submitButton.split(', ');
    const allSelectors = [...nextSelectors, ...submitSelectors];

    for (const sel of allSelectors) {
      try {
        const btn = await this.page.$(sel);
        if (btn && await btn.isVisible()) return btn;
      } catch { /* try next */ }
    }
    return null;
  }

  private async verifySuccess(): Promise<boolean> {
    try {
      const el = await this.page.$(NAUKRI_SELECTORS.apply.successMessage);
      return el !== null && await el.isVisible();
    } catch {
      return false;
    }
  }

  private async findFieldLabel(element: ElementHandle): Promise<string | null> {
    try {
      const id = await element.getAttribute('id');
      if (id) {
        const label = await this.page.$(`label[for="${id}"]`);
        if (label) {
          const text = await label.textContent();
          if (text?.trim()) return text.trim();
        }
      }

      const parent = await element.evaluateHandle(el => (el as Element).closest('div, label, fieldset'));
      const parentText = await parent.evaluate(el => {
        const labelEl = (el as HTMLElement).querySelector('label, span, p, div.label, div.question');
        return labelEl ? labelEl.textContent?.trim() ?? '' : '';
      });
      if (parentText) return parentText;

      const placeholder = await element.getAttribute('placeholder');
      if (placeholder?.trim()) return placeholder.trim();

      return null;
    } catch {
      return null;
    }
  }

  private async findRadioGroupLabel(radio: ElementHandle): Promise<string | null> {
    try {
      const container = await radio.evaluateHandle(el =>
        (el as Element).closest('fieldset, div.question, div.chatbot_question, div[class*="question"]'),
      );
      const text = await container.evaluate(el => {
        const labelEl = (el as HTMLElement).querySelector('legend, label, span, p, div.label');
        return labelEl ? labelEl.textContent?.trim() ?? '' : '';
      });
      return text || null;
    } catch {
      return null;
    }
  }

  private matchQuestionAnswer(questionText: string): string | null {
    const normalized = questionText.toLowerCase();
    for (const [pattern, answer] of Object.entries(this.questionnairePatterns)) {
      try {
        const regex = new RegExp(pattern, 'i');
        if (regex.test(normalized)) return answer;
      } catch {
        if (normalized.includes(pattern.toLowerCase())) return answer;
      }
    }
    return null;
  }
}
