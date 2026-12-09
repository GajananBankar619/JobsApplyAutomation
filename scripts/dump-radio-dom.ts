// ABOUTME: One-off script to dump the actual DOM structure of LinkedIn Easy Apply radio buttons.
// ABOUTME: Navigates to a specific job, opens the form, and saves the radio HTML to a file.

import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const JOB_URL = 'https://www.linkedin.com/jobs/view/4498691512';
const SESSION_PATH = path.resolve('data/sessions/linkedin.json');

async function main() {
  const session = JSON.parse(fs.readFileSync(SESSION_PATH, 'utf8'));
  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    viewport: { width: 1366, height: 768 },
  });
  await context.addCookies(session.cookies);

  const page = await context.newPage();
  await page.goto(JOB_URL, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(5000);

  // Click Easy Apply
  const easyApplyBtn = page.locator('button').filter({ hasText: /Easy Apply/i }).first();
  if (await easyApplyBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
    await easyApplyBtn.click();
    await page.waitForTimeout(3000);
  } else {
    console.log('No Easy Apply button found');
    await browser.close();
    return;
  }

  // Click Next until we reach the radio page
  for (let step = 0; step < 5; step++) {
    const nextBtn = page.locator('button').filter({ hasText: /^Next$/i }).first();
    if (await nextBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
      await nextBtn.click();
      await page.waitForTimeout(2000);
    } else {
      break;
    }
  }

  // Dump ALL radio groups from the page
  const radioDump = await page.evaluate(() => {
    const radios = Array.from(document.querySelectorAll('input[type="radio"]'));
    const names = [...new Set(radios.map(r => r.getAttribute('name')))];

    const groups = names.map(name => {
      const groupRadios = radios.filter(r => r.getAttribute('name') === name);
      return {
        name,
        count: groupRadios.length,
        radios: groupRadios.map(r => ({
          id: r.id,
          value: r.getAttribute('value'),
          checked: (r as HTMLInputElement).checked,
          ariaLabel: r.getAttribute('aria-label'),
          // Parent element full dump
          parentTag: r.parentElement?.tagName,
          parentClass: (r.parentElement?.className || '').toString().slice(0, 100),
          parentInnerHTML: r.parentElement?.innerHTML?.slice(0, 1000),
          // All sibling elements
          siblings: r.parentElement ? Array.from(r.parentElement.children).map(c => ({
            tag: c.tagName,
            class: (c.className || '').toString().slice(0, 50),
            text: c.textContent?.trim().slice(0, 100),
            innerHTML: c.innerHTML?.slice(0, 300),
            outerHTML: c.outerHTML?.slice(0, 400),
          })) : [],
          // Label[for]
          labelForHTML: r.id ? document.querySelector(`label[for="${CSS.escape(r.id)}"]`)?.outerHTML?.slice(0, 500) : null,
          // Walk up 5 levels
          ancestors: (() => {
            const a: string[] = [];
            let el: Element | null = r.parentElement;
            for (let i = 0; i < 5 && el; i++) {
              a.push(`<${el.tagName.toLowerCase()} class="${(el.className || '').toString().slice(0, 60)}">`);
              el = el.parentElement;
            }
            return a;
          })(),
        })),
      };
    });
    return groups;
  });

  const outPath = path.resolve('data/radio-dom-dump.json');
  fs.writeFileSync(outPath, JSON.stringify(radioDump, null, 2));
  console.log(`Wrote radio DOM dump to ${outPath}`);
  console.log(`Found ${radioDump.length} radio groups, ${radioDump.reduce((s, g) => s + g.count, 0)} total radios`);

  // Also take a screenshot
  await page.screenshot({ path: path.resolve('data/screenshots/radio-page.png') });

  // Dismiss and close
  const closeBtn = page.locator('button[aria-label="Dismiss"]').first();
  if (await closeBtn.isVisible({ timeout: 1000 }).catch(() => false)) {
    await closeBtn.click();
    await page.waitForTimeout(1000);
    const discardBtn = page.locator('button').filter({ hasText: /Discard/i }).first();
    if (await discardBtn.isVisible({ timeout: 1500 }).catch(() => false)) {
      await discardBtn.click();
    }
  }

  await browser.close();
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
