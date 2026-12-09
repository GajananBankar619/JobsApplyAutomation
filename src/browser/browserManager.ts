// ABOUTME: Singleton managing a shared Playwright Chromium browser and context.
// ABOUTME: Handles launch, session restore, page creation, and graceful shutdown.

import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { applyStealthSettings, getRandomUserAgent, getStealthViewport } from './antiDetection.js';
import fs from 'fs/promises';

export class BrowserManager {
  private browser: Browser | null = null;
  private context: BrowserContext | null = null;

  async launch(options: {
    headless: boolean;
    sessionPath?: string;
  }): Promise<BrowserContext> {
    if (this.context) {
      return this.context;
    }

    const viewport = getStealthViewport();

    this.browser = await chromium.launch({
      headless: options.headless,
      channel: 'chrome',
      args: [
        '--disable-blink-features=AutomationControlled',
        '--disable-infobars',
        '--no-first-run',
        '--start-maximized',
      ],
    });

    let storageState: string | undefined;
    if (options.sessionPath) {
      try {
        await fs.access(options.sessionPath);
        storageState = options.sessionPath;
      } catch {
        // Session file doesn't exist, start fresh
      }
    }

    this.context = await this.browser.newContext({
      userAgent: getRandomUserAgent(),
      viewport: viewport ?? { width: 1920, height: 1080 },
      locale: 'en-IN',
      timezoneId: 'Asia/Kolkata',
      storageState: storageState,
    });

    await applyStealthSettings(this.context);

    return this.context;
  }

  async newPage(): Promise<Page> {
    if (!this.context) {
      throw new Error('Browser not launched. Call launch() first.');
    }
    return this.context.newPage();
  }

  async saveSession(path: string): Promise<void> {
    if (!this.context) {
      throw new Error('No active context to save session from.');
    }
    const state = await this.context.storageState();
    await fs.writeFile(path, JSON.stringify(state, null, 2), 'utf-8');
  }

  async close(): Promise<void> {
    if (this.context) {
      await this.context.close();
      this.context = null;
    }
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
    }
  }

  getContext(): BrowserContext | null {
    return this.context;
  }
}

export const browserManager = new BrowserManager();
