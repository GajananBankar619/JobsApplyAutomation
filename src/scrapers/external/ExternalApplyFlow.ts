// ABOUTME: Orchestrates external career site applications from any job board (LinkedIn, Naukri, etc).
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
    sourceHostname?: string,
  ): Promise<ATSFillResult> {
    if (dryRun) {
      logger.info(`[DRY RUN] Would click external Apply button for ${jobId}`);
      return { success: true, platform: 'unknown' };
    }

    try {
      // Click the Apply button and wait for a new tab (popup) or navigation
      logger.info(`Clicking external Apply button for ${jobId}...`);
      const targetPage = await this.clickAndCapturePage(applyButton, sourceHostname);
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

      // Track pages before handler runs so we can detect new tabs it opens
      const pagesBefore = this.context.pages().length;

      // Delegate to the matching handler
      const handler = this.getHandler(platform);
      let result = await handler.fillApplication(targetPage, this.applicantData, resumePath);

      // If the handler failed and new tabs appeared (multi-hop: job page -> ATS form),
      // re-detect ATS on the newest tab and try again with the correct handler
      if (!result.success) {
        const pagesNow = this.context.pages();
        if (pagesNow.length > pagesBefore) {
          const newestPage = pagesNow[pagesNow.length - 1];
          const hopUrl = newestPage.url();
          logger.info(`Multi-hop detected: new tab at ${hopUrl.slice(0, 100)}`);

          await newestPage.waitForLoadState('domcontentloaded', { timeout: 15000 }).catch(() => {});
          await delay(2000);

          const hopPlatform = await detectATS(newestPage);
          logger.info(`Re-detected ATS on hop: ${hopPlatform}`);

          const hopHandler = this.getHandler(hopPlatform);
          result = await hopHandler.fillApplication(newestPage, this.applicantData, resumePath);
          result.platform = hopPlatform;

          await this.takeScreenshot(newestPage, jobId, result.success ? 'external_success' : 'external_fail');
        } else {
          await this.takeScreenshot(targetPage, jobId, 'external_fail');
        }
      } else {
        await this.takeScreenshot(targetPage, jobId, 'external_success');
      }

      // Close all extra tabs
      const allPages = this.context.pages();
      for (let i = allPages.length - 1; i >= 1; i--) {
        await allPages[i].close().catch(() => {});
      }
      if (allPages.length > 1) logger.debug('Closed external apply tabs');

      return { ...result, platform: result.platform ?? platform };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logger.error(`External apply flow error: ${message}`);
      return { success: false, platform: 'unknown', error: message };
    }
  }

  private async clickAndCapturePage(
    applyButton: ReturnType<Page['locator']>,
    sourceHostname?: string,
  ): Promise<Page | null> {
    const sourcePage = applyButton.page();
    const sourceHost = sourceHostname ?? new URL(sourcePage.url()).hostname;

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

    // Fallback 1: wait for same-page navigation (some Apply buttons redirect in-place)
    try {
      await sourcePage.waitForURL((url) => !url.toString().includes(sourceHost), { timeout: 10000 });
      logger.debug(`External apply redirected in same page to: ${sourcePage.url().slice(0, 80)}`);
      return sourcePage;
    } catch {
      // URL didn't change away from source — try other fallbacks
    }

    // Fallback 2: check all tabs for one that isn't the source site
    const pages = this.context.pages();
    if (pages.length > 1) {
      const externalPage = pages.find(p => !p.url().includes(sourceHost));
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
