// ABOUTME: Auth command handlers for Naukri login session management.
// ABOUTME: Opens a visible browser for manual login and persists the session for reuse.

import { loadConfig } from '../config/configLoader.js';
import { logger } from '../utils/logger.js';
import { browserManager } from '../browser/browserManager.js';
import { SessionManager } from '../browser/sessionManager.js';
import { resolveFromRoot } from '../utils/fileHelpers.js';
import { createInterface } from 'node:readline';

async function waitForEnter(prompt: string): Promise<void> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  return new Promise(resolve => {
    rl.question(prompt, () => {
      rl.close();
      resolve();
    });
  });
}

export async function authLogin(): Promise<void> {
  const config = await loadConfig();
  const sessionsDir = resolveFromRoot(config.paths.sessionsDir);
  const sessionManager = new SessionManager(sessionsDir);

  logger.info('Opening browser for manual Naukri login...');
  logger.info('Log in with your credentials. Complete any 2FA if prompted.');

  try {
    const context = await browserManager.launch({ headless: false });
    const page = await browserManager.newPage();

    await page.goto('https://www.naukri.com/nlogin/login', {
      waitUntil: 'domcontentloaded',
    });

    await waitForEnter('\nPress Enter after you have logged in successfully... ');

    const savedPath = await sessionManager.saveNaukriSession(context);
    logger.success(`Session saved to ${savedPath}`);
    logger.info('You can now run scrape and apply commands without logging in again.');
  } finally {
    await browserManager.close();
  }
}

export async function authStatus(): Promise<void> {
  const config = await loadConfig();
  const sessionsDir = resolveFromRoot(config.paths.sessionsDir);
  const sessionManager = new SessionManager(sessionsDir);

  const sessionData = await sessionManager.loadNaukriSession();
  if (!sessionData) {
    logger.warn('No saved Naukri session found. Run "auth login" to create one.');
    return;
  }

  logger.info('Checking session validity...');

  try {
    const sessionPath = sessionManager.getSessionPath('naukri');
    await browserManager.launch({ headless: true, sessionPath });
    const context = await browserManager.launch({ headless: true, sessionPath });

    const isValid = await sessionManager.isSessionValid(context);

    if (isValid) {
      logger.success('Naukri session: VALID');
    } else {
      logger.warn('Naukri session: EXPIRED - run "auth login" to refresh.');
    }
  } catch {
    logger.warn('Naukri session: COULD NOT VERIFY - run "auth login" to refresh.');
  } finally {
    await browserManager.close();
  }
}
