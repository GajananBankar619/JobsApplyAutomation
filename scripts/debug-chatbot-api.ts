// ABOUTME: Captures network traffic during Naukri chatbot interaction.
// ABOUTME: Clicks chatbot answer buttons and records the API calls to discover the answer-submit format.

import { chromium, type Request, type Response } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const SESSION_PATH = path.resolve('data/sessions/naukri.json');
const OUTPUT_DIR = path.resolve('data/debug');

const JOB_URL = process.argv[2];
if (!JOB_URL) {
  console.error('Usage: npx tsx scripts/debug-chatbot-api.ts <naukri-job-url>');
  process.exit(1);
}

interface CapturedRequest {
  url: string;
  method: string;
  postData: string | null;
  timestamp: number;
  responseStatus?: number;
  responseBody?: string;
}

async function main() {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  const session = JSON.parse(fs.readFileSync(SESSION_PATH, 'utf8'));
  const browser = await chromium.launch({ headless: false, channel: 'chrome' });
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    viewport: { width: 1366, height: 768 },
    locale: 'en-IN',
    timezoneId: 'Asia/Kolkata',
    storageState: session,
  });

  const page = await context.newPage();
  const captured: CapturedRequest[] = [];

  page.on('request', (request: Request) => {
    const type = request.resourceType();
    if (type !== 'xhr' && type !== 'fetch') return;
    const url = request.url();
    if (!url.includes('naukri.com')) return;
    captured.push({
      url,
      method: request.method(),
      postData: request.postData(),
      timestamp: Date.now(),
    });
  });

  page.on('response', async (response: Response) => {
    const request = response.request();
    const type = request.resourceType();
    if (type !== 'xhr' && type !== 'fetch') return;
    const url = request.url();
    if (!url.includes('naukri.com')) return;
    const entry = captured.find(r => r.url === url && !r.responseStatus);
    if (entry) {
      entry.responseStatus = response.status();
      try { entry.responseBody = await response.text(); } catch {}
    }
  });

  page.on('websocket', (ws) => {
    console.log(`[WS] Opened: ${ws.url()}`);
    ws.on('framesent', (data) => console.log(`[WS-OUT] ${String(data.payload).slice(0, 300)}`));
    ws.on('framereceived', (data) => console.log(`[WS-IN] ${String(data.payload).slice(0, 300)}`));
  });

  console.log(`Navigating to: ${JOB_URL}`);
  await page.goto(JOB_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });

  for (let tick = 0; tick < 10; tick++) {
    await new Promise(r => setTimeout(r, 1500));
    const bodyLen = await page.locator('body').evaluate(el => (el as HTMLElement).innerText?.length ?? 0);
    if (bodyLen > 500) break;
  }

  // Click Apply
  const btn = await page.$('button#apply-button');
  if (!btn) { console.error('No apply button found'); await browser.close(); return; }
  console.log('Clicking Apply...');
  const preClickCount = captured.length;
  await btn.click();
  await new Promise(r => setTimeout(r, 4000));

  // Dump chatbot modal HTML
  const modalHTML = await page.evaluate(() => {
    const modal = document.querySelector('div.chatbot_Modal, div[class*="chatbot"], div[class*="apply-modal"]');
    return modal ? modal.outerHTML.slice(0, 5000) : 'NO MODAL FOUND';
  });
  console.log('\n=== CHATBOT MODAL HTML (first 5000 chars) ===');
  console.log(modalHTML);
  fs.writeFileSync(path.join(OUTPUT_DIR, 'chatbot-modal.html'), modalHTML, 'utf8');

  // Find clickable elements inside chatbot
  const clickables = await page.evaluate(() => {
    const modal = document.querySelector('div.chatbot_Modal, div[class*="chatbot"], div[class*="apply-modal"]');
    if (!modal) return [];
    const els = modal.querySelectorAll('button, div[role="button"], span[role="button"], div[class*="option"], div[class*="btn"], a[class*="btn"], input[type="radio"], label');
    return Array.from(els).map(el => ({
      tag: el.tagName,
      text: el.textContent?.trim().slice(0, 80) ?? '',
      className: el.className?.slice(0, 100) ?? '',
      visible: (el as HTMLElement).offsetParent !== null,
    }));
  });
  console.log('\n=== CLICKABLE ELEMENTS IN CHATBOT ===');
  clickables.forEach(c => console.log(`  ${c.tag} "${c.text}" class="${c.className}" visible=${c.visible}`));

  // Try clicking chatbot option buttons
  console.log('\n=== CLICKING CHATBOT OPTIONS ===');
  for (let step = 0; step < 10; step++) {
    await new Promise(r => setTimeout(r, 1500));

    // Look for option buttons by common patterns
    const optionBtns = await page.$$('div[class*="option"] button, div[class*="chatbot"] button, div[class*="pb_"] , div[class*="option_"]');
    const textBtns = await page.$$('div[class*="chatbot"] div[role="button"]');
    const allBtns = [...optionBtns, ...textBtns];

    // Also try finding buttons with text "Yes", "No", "Next", "Submit"
    const yesBtn = await page.$('button:has-text("Yes"), div:has-text("Yes"):not(:has(*:has-text("Yes")))');

    // Fill any text inputs
    const inputs = await page.$$('div[class*="chatbot"] input[type="text"], div[class*="chatbot"] textarea, div[class*="apply-modal"] input');
    for (const input of inputs) {
      if (await input.isVisible().catch(() => false)) {
        const val = await input.inputValue().catch(() => '');
        if (!val.trim()) {
          console.log(`  Step ${step + 1}: Filling text input with "6"`);
          await input.fill('6').catch(() => {});
          await new Promise(r => setTimeout(r, 500));
        }
      }
    }

    // Try to find and click the first visible option/button
    let clicked = false;
    // Try page.locator approach for more flexible matching
    const optionLocator = page.locator('div.chatbot_Modal button, div[class*="chatbot"] button, div[class*="apply-modal"] button').first();
    if (await optionLocator.isVisible({ timeout: 1000 }).catch(() => false)) {
      const text = await optionLocator.textContent();
      console.log(`  Step ${step + 1}: Clicking chatbot button "${text?.trim().slice(0, 50)}"`);
      await optionLocator.click().catch(() => {});
      clicked = true;
    }

    if (!clicked && yesBtn) {
      const text = await yesBtn.textContent();
      console.log(`  Step ${step + 1}: Clicking Yes button "${text?.trim().slice(0, 50)}"`);
      await yesBtn.click().catch(() => {});
      clicked = true;
    }

    if (!clicked) {
      console.log(`  Step ${step + 1}: No clickable element found — stopping.`);
      break;
    }

    await new Promise(r => setTimeout(r, 2000));
    await page.screenshot({ path: path.join(OUTPUT_DIR, `chatbot-step-${step + 1}.png`) });
  }

  // Save all captured API calls after the apply click
  const postClickCalls = captured.filter(r => r.timestamp >= preClickCount);
  const naukriCalls = postClickCalls.filter(r =>
    r.url.includes('apply') || r.url.includes('chatbot') || r.url.includes('workflow') || r.method === 'POST'
  );

  const outputFile = path.join(OUTPUT_DIR, 'chatbot-api-capture.json');
  fs.writeFileSync(outputFile, JSON.stringify(naukriCalls, null, 2), 'utf8');
  console.log(`\nSaved ${naukriCalls.length} chatbot-related API calls to ${outputFile}`);

  for (const req of naukriCalls) {
    console.log(`\n${req.method} ${req.url}`);
    if (req.postData) console.log(`  Body: ${req.postData.slice(0, 500)}`);
    if (req.responseStatus) console.log(`  Status: ${req.responseStatus}`);
    if (req.responseBody) console.log(`  Response: ${req.responseBody.slice(0, 500)}`);
  }

  await browser.close();
}

main().catch(err => { console.error(err); process.exit(1); });
