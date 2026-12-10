// ABOUTME: Debug script to investigate Quest Global Apply button behavior.
// ABOUTME: Takes screenshots before and after clicking Apply.

process.env.LOG_LEVEL = 'debug';

import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const JOB_URL = 'https://in.linkedin.com/jobs/view/automation-engineer-at-quest-global-4500656511';
const SESSION_PATH = path.resolve('data/sessions/linkedin.json');

async function main() {
  const session = JSON.parse(fs.readFileSync(SESSION_PATH, 'utf8'));
  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    viewport: { width: 1366, height: 768 },
  });
  await context.addCookies(session.cookies);
  const page = await context.newPage();

  await page.goto(JOB_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
  for (let tick = 0; tick < 10; tick++) {
    await new Promise(r => setTimeout(r, 1500));
    const bodyLen = await page.locator('body').evaluate(el => (el as HTMLElement).innerText?.length ?? 0);
    if (bodyLen > 500) break;
  }

  // Screenshot before click
  await page.screenshot({ path: 'data/screenshots/debug_quest_before.png' });

  // Find Apply button and inspect it
  const applyBtns = page.locator('button, a').filter({ hasText: /Apply/i });
  const count = await applyBtns.count();
  console.log(`Found ${count} Apply-like buttons:`);
  for (let i = 0; i < count; i++) {
    const btn = applyBtns.nth(i);
    const text = await btn.textContent();
    const tag = await btn.evaluate(el => el.tagName);
    const href = await btn.getAttribute('href').catch(() => null);
    const target = await btn.getAttribute('target').catch(() => null);
    const onclick = await btn.getAttribute('onclick').catch(() => null);
    console.log(`  ${i}: <${tag}> text="${text?.trim()}" href="${href}" target="${target}" onclick="${onclick}"`);
  }

  // Click the first Apply button
  const applyBtn = applyBtns.first();
  if (await applyBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
    console.log('\nClicking Apply...');
    await applyBtn.click();
    await new Promise(r => setTimeout(r, 5000));

    // Check all pages
    const pages = context.pages();
    console.log(`\nAfter click: ${pages.length} page(s)`);
    for (const p of pages) {
      console.log(`  URL: ${p.url()}`);
    }

    // Screenshot after click
    await page.screenshot({ path: 'data/screenshots/debug_quest_after.png' });
  }

  await browser.close();
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
