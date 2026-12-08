// ABOUTME: Auth command handlers for Naukri and LinkedIn login session management.
// ABOUTME: Opens a visible browser for manual login and persists the session for reuse.

import { loadConfig } from '../config/configLoader.js';
import { logger } from '../utils/logger.js';
import { browserManager } from '../browser/browserManager.js';
import { SessionManager } from '../browser/sessionManager.js';
import { NaukriLoginPage } from '../scrapers/naukri/NaukriLoginPage.js';
import { resolveFromRoot } from '../utils/fileHelpers.js';
import { LINKEDIN_SELECTORS } from '../scrapers/linkedin/selectors.js';
import { delay } from '../utils/rateLimit.js';

type SiteType = 'naukri' | 'linkedin';

const LOGIN_URLS: Record<SiteType, string> = {
  naukri: 'https://www.naukri.com/nlogin/login',
  linkedin: 'https://www.linkedin.com/login',
};

export async function authLogin(site: SiteType = 'naukri'): Promise<void> {
  const config = await loadConfig();
  const sessionsDir = resolveFromRoot(config.paths.sessionsDir);
  const sessionManager = new SessionManager(sessionsDir);

  logger.info(`Opening browser for manual ${site} login...`);
  logger.info('Log in with your credentials. Complete any 2FA if prompted.');

  try {
    const context = await browserManager.launch({ headless: false });
    const page = await browserManager.newPage();

    if (site === 'naukri') {
      const loginPage = new NaukriLoginPage(page);
      await loginPage.navigate();
      const loggedIn = await loginPage.waitForManualLogin(300_000);
      if (!loggedIn) {
        logger.error('Login timed out. Please try again.');
        return;
      }
      const savedPath = await sessionManager.saveNaukriSession(context);
      logger.success(`Session saved to ${savedPath}`);
    } else {
      await page.goto(LOGIN_URLS[site], { waitUntil: 'domcontentloaded', timeout: 30000 });

      // Poll for logged-in state — check URL redirect away from /login
      logger.info('Waiting for manual login...');
      let loggedIn = false;
      for (let i = 0; i < 150; i++) {
        await delay(2000);
        const url = page.url();
        if (!url.includes('/login') && !url.includes('/checkpoint') && url.includes('linkedin.com')) {
          loggedIn = true;
          break;
        }
      }

      if (!loggedIn) {
        logger.error('Login timed out. Please try again.');
        return;
      }

      logger.success('Login detected.');
      const sessionPath = sessionManager.getSessionPath('linkedin');
      const state = await context.storageState();
      const { writeFile, mkdir } = await import('node:fs/promises');
      const path = await import('node:path');
      await mkdir(path.dirname(sessionPath), { recursive: true });
      await writeFile(sessionPath, JSON.stringify(state, null, 2), 'utf-8');
      logger.success(`Session saved to ${sessionPath}`);
    }

    logger.info(`You can now run scrape and apply commands for ${site} without logging in again.`);
  } finally {
    await browserManager.close();
  }
}

export async function authStatus(site: SiteType = 'naukri'): Promise<void> {
  const config = await loadConfig();
  const sessionsDir = resolveFromRoot(config.paths.sessionsDir);
  const sessionManager = new SessionManager(sessionsDir);

  const sessionExists = await sessionManager.sessionFileExists(site);
  if (!sessionExists) {
    logger.warn(`No saved ${site} session found. Run "auth login --site ${site}" to create one.`);
    return;
  }

  logger.success(`${site} session file exists.`);
}
