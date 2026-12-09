// ABOUTME: Tests the radio button fix on a known job with radio buttons.
// ABOUTME: Navigates to Script Assist job, opens Easy Apply, and runs the form handler.

// Must be set before any imports that use the logger
process.env.LOG_LEVEL = 'debug';

import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { LinkedInApplyFlow } from '../src/scrapers/linkedin/LinkedInApplyFlow.js';

const JOB_URL = 'https://www.linkedin.com/jobs/view/4499342140';
const JOB_ID = '4499342140';
const SESSION_PATH = path.resolve('data/sessions/linkedin.json');
const RESUME_PATH = path.resolve('Gajanan_Bankar_Resume.pdf');

async function main() {

  const session = JSON.parse(fs.readFileSync(SESSION_PATH, 'utf8'));
  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    viewport: { width: 1366, height: 768 },
  });
  await context.addCookies(session.cookies);

  const page = await context.newPage();

  const flow = new LinkedInApplyFlow(page);
  const result = await flow.apply(
    JOB_URL,
    JOB_ID,
    'Senior QA Automation Engineer – Playwright & TypeScript',
    'Script Assist',
    false,
    RESUME_PATH,
  );

  console.log('\n=== RESULT ===');
  console.log(JSON.stringify(result, null, 2));

  await browser.close();
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
