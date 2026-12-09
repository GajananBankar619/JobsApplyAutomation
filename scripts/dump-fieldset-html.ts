// ABOUTME: Dumps the full fieldset HTML and CSS pseudo-element content for radio buttons.
// ABOUTME: Used to understand LinkedIn's radio button rendering strategy.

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

  // Dump full fieldset HTML + CSS pseudo-element content
  const dump = await page.evaluate(() => {
    const fieldsets = Array.from(document.querySelectorAll('fieldset'));
    const fieldsetData = fieldsets.map((fs, fi) => {
      const legend = fs.querySelector('legend');
      const radios = Array.from(fs.querySelectorAll('input[type="radio"]'));

      // Get CSS ::before and ::after content for labels
      const labelPseudo = radios.map(r => {
        const id = r.id;
        const label = id ? document.querySelector(`label[for="${CSS.escape(id)}"]`) : null;
        if (!label) return { id, before: 'no-label', after: 'no-label' };
        const beforeStyle = window.getComputedStyle(label, '::before');
        const afterStyle = window.getComputedStyle(label, '::after');
        return {
          id,
          before: beforeStyle.content,
          after: afterStyle.content,
          beforeAll: `content="${beforeStyle.content}" display="${beforeStyle.display}" width="${beforeStyle.width}" height="${beforeStyle.height}"`,
          afterAll: `content="${afterStyle.content}" display="${afterStyle.display}" width="${afterStyle.width}" height="${afterStyle.height}"`,
        };
      });

      return {
        index: fi,
        legend: legend?.textContent?.trim() ?? 'no-legend',
        legendHTML: legend?.outerHTML?.slice(0, 500) ?? 'none',
        fieldsetInnerHTML: fs.innerHTML.slice(0, 3000),
        radioCount: radios.length,
        labelPseudo,
      };
    });

    // Also check the div structure around radios
    const radios = Array.from(document.querySelectorAll('input[type="radio"]'));
    const names = [...new Set(radios.map(r => r.getAttribute('name')))];
    const groupData = names.map(name => {
      const group = radios.filter(r => r.getAttribute('name') === name);
      // Find the common ancestor that contains all radios + their option labels
      const first = group[0];
      // Walk up to find the div that has multiple option wrappers
      let optionContainer = first.parentElement?.parentElement; // div.makg4m's parent
      const optionContainerHTML = optionContainer?.innerHTML?.slice(0, 2000) ?? 'null';

      // Check all text visible near the radios
      const allVisibleText: string[] = [];
      group.forEach(r => {
        let el: Element | null = r;
        for (let d = 0; d < 6 && el; d++) {
          const text = el.textContent?.trim();
          if (text && !allVisibleText.includes(text)) allVisibleText.push(text.slice(0, 100));
          el = el.parentElement;
        }
      });

      return { name, count: group.length, optionContainerHTML, allVisibleText };
    });

    return { fieldsetData, groupData };
  });

  const outPath = path.resolve('data/fieldset-dump.json');
  fs.writeFileSync(outPath, JSON.stringify(dump, null, 2));
  console.log(`Wrote fieldset dump to ${outPath}`);
  console.log(`Found ${dump.fieldsetData.length} fieldsets, ${dump.groupData.length} radio groups`);

  // Print key findings
  for (const fs of dump.fieldsetData) {
    console.log(`\nFieldset ${fs.index}: legend="${fs.legend}" radios=${fs.radioCount}`);
    for (const lp of fs.labelPseudo) {
      console.log(`  Radio ${lp.id}: before=${lp.before} after=${lp.after}`);
    }
  }

  // Dismiss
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
