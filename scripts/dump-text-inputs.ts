// ABOUTME: Diagnostic script to dump text input attributes on a LinkedIn Easy Apply form.
// ABOUTME: Navigates to a job, opens the modal, and reports aria-label, placeholder, etc.

process.env.LOG_LEVEL = 'debug';

import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const JOB_URL = 'https://www.linkedin.com/jobs/view/4499345039';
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

  await page.goto(JOB_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(3000);

  // Click Easy Apply
  const applyBtn = page.locator('button').filter({ hasText: /Easy Apply/i }).first();
  await applyBtn.click();
  await page.waitForTimeout(3000);

  // Click through to the form page with text inputs
  for (let i = 0; i < 5; i++) {
    const nextBtn = page.locator('button').filter({ hasText: /^Next$/i }).first();
    if (await nextBtn.isVisible({ timeout: 1000 }).catch(() => false)) {
      await nextBtn.click();
      await page.waitForTimeout(2000);
    } else {
      break;
    }
  }

  // Now dump all text inputs and textareas
  const inputs = await page.evaluate(() => {
    const modal = document.querySelector('h2, h3');
    let scope: Element = document.body;
    const headers = document.querySelectorAll('h2, h3');
    for (const h of Array.from(headers)) {
      if (/Apply to/i.test(h.textContent ?? '')) {
        scope = h.closest('div[class]') ?? document.body;
        break;
      }
    }

    const results: any[] = [];
    const els = scope.querySelectorAll('input[type="text"], input[type="number"], input:not([type]):not([type="hidden"]):not([type="radio"]):not([type="checkbox"]):not([type="file"]), textarea');
    for (const el of Array.from(els)) {
      const inp = el as HTMLInputElement;
      const id = inp.id;
      const ariaLabel = inp.getAttribute('aria-label');
      const placeholder = inp.placeholder;
      const name = inp.name;
      const type = inp.type;
      const maxLength = inp.maxLength;
      const value = inp.value;

      // Check for label[for]
      let labelText = '';
      if (id) {
        const lbl = document.querySelector(`label[for="${CSS.escape(id)}"]`);
        labelText = lbl?.textContent?.trim() ?? '';
      }

      // Look for nearby text
      let nearbyText = '';
      let container: Element | null = el;
      for (let d = 0; d < 5 && container; d++) {
        const prevSib = container.previousElementSibling;
        if (prevSib) {
          const text = prevSib.textContent?.trim();
          if (text && text.length > 3 && text.length < 300) {
            nearbyText = text;
            break;
          }
        }
        container = container.parentElement;
      }

      results.push({ id, type, ariaLabel, placeholder, name, maxLength, value, labelText, nearbyText, tagName: el.tagName });
    }
    return results;
  });

  console.log('\n=== TEXT INPUTS IN MODAL ===');
  for (const inp of inputs) {
    console.log(JSON.stringify(inp, null, 2));
    console.log('---');
  }

  await page.waitForTimeout(5000);
  await browser.close();
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
