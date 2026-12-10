// ABOUTME: Orchestrates external career site applications after clicking LinkedIn's "Apply" button.
// ABOUTME: Detects ATS platform, delegates to the matching handler, returns success/failure.

import type { Page, BrowserContext } from 'playwright';
import type { ApplicantData, ATSFillResult } from './types.js';
import { detectATS } from './atsDetector.js';
import { WorkdayHandler } from './handlers/workdayHandler.js';
import { GreenhouseHandler } from './handlers/greenhouseHandler.js';
import { LeverHandler } from './handlers/leverHandler.js';
import { GenericHandler } from './handlers/genericHandler.js';
import { logger } from '../../utils/logger.js';
import { delay } from '../../utils/rateLimit.js';
import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import { resolveFromRoot } from '../../utils/fileHelpers.js';

export class ExternalApplyFlow {
  constructor(
    private context: BrowserContext,
    private applicantData: ApplicantData,
  ) {}

  async apply(
    applyButton: ReturnType<Page['locator']>,
    jobId: string,
    resumePath: string,
    dryRun: boolean,
  ): Promise<ATSFillResult> {
    if (dryRun) {
      logger.info(`[DRY RUN] Would click external Apply button for ${jobId}`);
      return { success: true, platform: 'unknown' };
    }

    try {
      // Click the Apply button and wait for a new tab (popup) or navigation
      logger.info(`Clicking external Apply button for ${jobId}...`);
      const targetPage = await this.clickAndCapturePage(applyButton);
      if (!targetPage) {
        return { success: false, platform: 'unknown', error: 'No page opened after clicking Apply' };
      }

      await targetPage.waitForLoadState('domcontentloaded', { timeout: 20000 }).catch(() => {});
      await delay(2000);

      const targetUrl = targetPage.url();
      logger.info(`External redirect URL: ${targetUrl.slice(0, 100)}`);

      // Detect ATS platform
      const platform = await detectATS(targetPage);
      logger.info(`Detected ATS platform: ${platform}`);

      // Delegate to the matching handler
      const handler = this.getHandler(platform);
      const result = await handler.fillApplication(targetPage, this.applicantData, resumePath);

      // Take a screenshot regardless of outcome
      await this.takeScreenshot(targetPage, jobId, result.success ? 'external_success' : 'external_fail');

      // Close the external tab if it's separate from the original page
      const pages = this.context.pages();
      if (pages.length > 1 && targetPage !== pages[0]) {
        await targetPage.close().catch(() => {});
        logger.debug('Closed external apply tab');
      }

      return { ...result, platform };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logger.error(`External apply flow error: ${message}`);
      return { success: false, platform: 'unknown', error: message };
    }
  }

  private async clickAndCapturePage(applyButton: ReturnType<Page['locator']>): Promise<Page | null> {
    try {
      await applyButton.scrollIntoViewIfNeeded().catch(() => {});
      await delay(500);

      // Listen for new tab and click simultaneously
      const [newPage] = await Promise.all([
        this.context.waitForEvent('page', { timeout: 10000 }),
        applyButton.click(),
      ]).catch(() => [null]);

      if (newPage) {
        logger.debug('External apply opened in new tab');
        return newPage;
      }
    } catch {
      // waitForEvent may timeout if the navigation happens on the same page
    }

    // Fallback: the click may have navigated the current page instead of opening a new tab
    // In that case, the apply button's page is now on the external site
    const pages = this.context.pages();
    const lastPage = pages[pages.length - 1];
    await delay(2000);

    // Check if URL changed to an external site
    const url = lastPage.url();
    if (!url.includes('linkedin.com')) {
      logger.debug('External apply redirected in same page');
      return lastPage;
    }

    // One more attempt: some Apply buttons use href with target="_blank"
    // The new tab may have already opened before our listener
    if (pages.length > 1) {
      const externalPage = pages.find(p => !p.url().includes('linkedin.com'));
      if (externalPage) {
        logger.debug('Found existing external tab');
        return externalPage;
      }
    }

    logger.debug('No external page captured after clicking Apply');
    return null;
  }

  private getHandler(platform: string) {
    switch (platform) {
      case 'workday': return new WorkdayHandler();
      case 'greenhouse': return new GreenhouseHandler();
      case 'lever': return new LeverHandler();
      default: return new GenericHandler();
    }
  }

  private async takeScreenshot(page: Page, jobId: string, label: string): Promise<void> {
    try {
      const dir = resolveFromRoot('data', 'screenshots');
      await mkdir(dir, { recursive: true });
      const ts = Date.now();
      const filename = `external_${jobId}_${label}_${ts}.png`;
      const filePath = path.join(dir, filename);
      await page.screenshot({ path: filePath, fullPage: false });
      logger.debug(`Screenshot saved: ${filePath}`);
    } catch (err) {
      logger.debug(`Screenshot failed: ${err instanceof Error ? err.message : err}`);
    }
  }
}
