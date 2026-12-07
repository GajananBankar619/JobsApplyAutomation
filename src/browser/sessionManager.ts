// ABOUTME: Persists and restores Playwright browser sessions via storageState JSON files.
// ABOUTME: Validates whether a saved Naukri session is still authenticated.

import type { BrowserContext } from 'playwright';
import fs from 'fs/promises';
import path from 'path';

export class SessionManager {
  constructor(private sessionsDir: string) {}

  getSessionPath(site: 'naukri' | 'linkedin'): string {
    return path.join(this.sessionsDir, `${site}.json`);
  }

  async saveNaukriSession(context: BrowserContext): Promise<string> {
    await fs.mkdir(this.sessionsDir, { recursive: true });
    const sessionPath = this.getSessionPath('naukri');
    const state = await context.storageState();
    await fs.writeFile(sessionPath, JSON.stringify(state, null, 2), 'utf-8');
    return sessionPath;
  }

  async loadNaukriSession(): Promise<object | null> {
    const sessionPath = this.getSessionPath('naukri');
    try {
      const raw = await fs.readFile(sessionPath, 'utf-8');
      return JSON.parse(raw) as object;
    } catch {
      return null;
    }
  }

  async isSessionValid(context: BrowserContext): Promise<boolean> {
    const page = await context.newPage();
    try {
      await page.goto('https://www.naukri.com/mnjuser/homepage', {
        waitUntil: 'domcontentloaded',
        timeout: 15000,
      });

      const loggedIn = await page
        .locator('a[href*="mnjuser"], div.nI-gNb-drawer__icon, span.nI-gNb-sb__icon')
        .first()
        .isVisible({ timeout: 5000 })
        .catch(() => false);

      return loggedIn;
    } catch {
      return false;
    } finally {
      await page.close();
    }
  }

  async sessionFileExists(site: 'naukri' | 'linkedin'): Promise<boolean> {
    try {
      await fs.access(this.getSessionPath(site));
      return true;
    } catch {
      return false;
    }
  }
}
