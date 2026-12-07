// ABOUTME: Playwright page object for the Naukri login page.
// ABOUTME: Navigates to login and polls for manual login completion.

import type { Page } from 'playwright';
import { NAUKRI_SELECTORS } from './selectors.js';
import { logger } from '../../utils/logger.js';
import { delay } from '../../utils/rateLimit.js';

export class NaukriLoginPage {
  constructor(private page: Page) {}

  async navigate(): Promise<void> {
    await this.page.goto('https://www.naukri.com/nlogin/login', {
      waitUntil: 'domcontentloaded',
      timeout: 30_000,
    });
    await this.page.waitForTimeout(1000);
  }

  async isLoggedIn(): Promise<boolean> {
    try {
      const indicator = await this.page.$(NAUKRI_SELECTORS.login.loggedInIndicator);
      return indicator !== null;
    } catch {
      return false;
    }
  }

  async waitForManualLogin(timeoutMs = 300_000): Promise<boolean> {
    const startTime = Date.now();
    const pollIntervalMs = 2000;

    logger.info('Waiting for manual login...');

    while (Date.now() - startTime < timeoutMs) {
      const loggedIn = await this.isLoggedIn();
      if (loggedIn) {
        logger.success('Login detected.');
        return true;
      }

      const urlNow = this.page.url();
      if (
        urlNow.includes('naukri.com') &&
        !urlNow.includes('login') &&
        !urlNow.includes('nlogin')
      ) {
        logger.success('Redirected away from login page — assuming login succeeded.');
        return true;
      }

      await delay(pollIntervalMs);
    }

    logger.warn('Login wait timed out after ' + Math.round(timeoutMs / 1000) + ' seconds.');
    return false;
  }
}
