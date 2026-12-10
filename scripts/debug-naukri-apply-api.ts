// ABOUTME: Captures network traffic during Naukri apply flow to discover the API shape.
// ABOUTME: Records all XHR/fetch requests during chatbot interaction for direct API bypass.

process.env.LOG_LEVEL = 'debug';

import { chromium, type Request, type Response } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const SESSION_PATH = path.resolve('data/sessions/naukri.json');
const OUTPUT_DIR = path.resolve('data/debug');
const CAPTURE_FILE = path.join(OUTPUT_DIR, 'naukri-apply-api-capture.json');
const SUMMARY_FILE = path.join(OUTPUT_DIR, 'naukri-apply-api-summary.json');

const JOB_URL = process.argv[2];
if (!JOB_URL) {
  console.error('Usage: npx tsx scripts/debug-naukri-apply-api.ts <naukri-job-url>');
  process.exit(1);
}

interface CapturedRequest {
  url: string;
  method: string;
  resourceType: string;
  headers: Record<string, string>;
  postData: string | null;
  timestamp: number;
  responseStatus?: number;
  responseHeaders?: Record<string, string>;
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

  // Capture all XHR/fetch requests
  page.on('request', (request: Request) => {
    const type = request.resourceType();
    if (type === 'xhr' || type === 'fetch') {
      const url = request.url();
      captured.push({
        url,
        method: request.method(),
        resourceType: type,
        headers: request.headers(),
        postData: request.postData(),
        timestamp: Date.now(),
      });
      console.log(`[REQ] ${request.method()} ${url.slice(0, 120)}`);
    }
  });

  // Capture responses for already-tracked requests
  page.on('response', async (response: Response) => {
    const request = response.request();
    const type = request.resourceType();
    if (type !== 'xhr' && type !== 'fetch') return;

    const url = request.url();
    const entry = captured.find(r => r.url === url && !r.responseStatus);
    if (entry) {
      entry.responseStatus = response.status();
      entry.responseHeaders = response.headers();
      try {
        entry.responseBody = await response.text();
      } catch {
        entry.responseBody = '[could not read body]';
      }
      console.log(`[RES] ${response.status()} ${url.slice(0, 120)}`);
    }
  });

  // Also capture WebSocket connections
  page.on('websocket', (ws) => {
    console.log(`[WS] WebSocket opened: ${ws.url()}`);
    ws.on('framereceived', (data) => {
      console.log(`[WS-IN] ${String(data.payload).slice(0, 200)}`);
    });
    ws.on('framesent', (data) => {
      console.log(`[WS-OUT] ${String(data.payload).slice(0, 200)}`);
    });
  });

  console.log(`\nNavigating to: ${JOB_URL}\n`);
  await page.goto(JOB_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });

  // Wait for SPA render
  for (let tick = 0; tick < 10; tick++) {
    await new Promise(r => setTimeout(r, 1500));
    const bodyLen = await page.locator('body').evaluate(el => (el as HTMLElement).innerText?.length ?? 0);
    if (bodyLen > 500) break;
  }
  await new Promise(r => setTimeout(r, 1000));

  console.log('\n--- Page loaded. Looking for Apply button ---\n');

  // Find and click Apply button
  const applyBtn = await page.$('button#apply-button');
  const companyBtn = await page.$('button#company-site-button, button.company-site-button');

  const btn = applyBtn ?? companyBtn;
  if (!btn) {
    console.error('No apply button found on page.');
    await page.screenshot({ path: path.join(OUTPUT_DIR, 'debug-no-button.png') });
    await browser.close();
    return;
  }

  const btnText = await btn.textContent();
  console.log(`Found button: "${btnText?.trim()}"`);
  console.log('\n--- Clicking Apply (capturing network traffic) ---\n');

  // Mark the timestamp before click
  const preClickTimestamp = Date.now();
  await btn.click();
  await new Promise(r => setTimeout(r, 3000));

  // Screenshot after click
  await page.screenshot({ path: path.join(OUTPUT_DIR, 'debug-after-click.png') });

  // Check what appeared
  const chatbotModal = await page.$('div.chatbot_Modal, div.apply-modal, div[class*="chatbot"], div[class*="apply-modal"]');
  const hasChatbot = chatbotModal && await chatbotModal.isVisible().catch(() => false);
  console.log(`\nChatbot modal detected: ${hasChatbot}`);

  if (hasChatbot) {
    console.log('\n--- Chatbot detected. Interacting to capture API calls ---\n');

    // Fill fields and click through chatbot steps to capture the API calls
    for (let step = 0; step < 15; step++) {
      await new Promise(r => setTimeout(r, 1500));

      // Fill any visible text inputs
      const inputs = await page.$$('input[type="text"]:not([readonly]), textarea:not([readonly])');
      for (const input of inputs) {
        if (await input.isVisible().catch(() => false)) {
          const val = await input.inputValue();
          if (!val.trim()) {
            await input.fill('6').catch(() => {});
          }
        }
      }

      // Click first visible radio in each group
      const radios = await page.$$('input[type="radio"]');
      const clickedGroups = new Set<string>();
      for (const radio of radios) {
        const name = await radio.getAttribute('name');
        if (name && !clickedGroups.has(name) && await radio.isVisible().catch(() => false)) {
          await radio.click().catch(() => {});
          clickedGroups.add(name);
        }
      }

      // Select first non-empty option in dropdowns
      const selects = await page.$$('select');
      for (const select of selects) {
        if (await select.isVisible().catch(() => false)) {
          const options = await select.$$('option');
          for (const opt of options) {
            const val = await opt.getAttribute('value');
            if (val && val !== '' && val !== 'Select') {
              await select.selectOption(val).catch(() => {});
              break;
            }
          }
        }
      }

      // Find next/submit button
      const nextBtn = await page.$('button.chatbot_nextBtn, button[class*="next"]');
      const submitBtn = await page.$('button[type="submit"], button.submit-btn, button[class*="submit"]');
      const actionBtn = nextBtn ?? submitBtn;

      if (!actionBtn || !(await actionBtn.isVisible().catch(() => false))) {
        console.log(`Step ${step + 1}: no next/submit button — flow may be done.`);
        break;
      }

      const actionText = (await actionBtn.textContent())?.trim() ?? '';
      console.log(`Step ${step + 1}: clicking "${actionText}"`);
      await actionBtn.click();
      await new Promise(r => setTimeout(r, 2000));

      // Screenshot each step
      await page.screenshot({ path: path.join(OUTPUT_DIR, `debug-step-${step + 1}.png`) });

      if (actionText.toLowerCase().includes('submit') || actionText.toLowerCase().includes('apply')) {
        console.log('Submit/Apply clicked — waiting for response...');
        await new Promise(r => setTimeout(r, 3000));
        break;
      }

      // Check for success
      const success = await page.$('div.apply-success, div[class*="success"], span[class*="success"]');
      if (success && await success.isVisible().catch(() => false)) {
        console.log('Success message detected!');
        break;
      }
    }
  } else {
    console.log('No chatbot — checking for easy apply or redirect...');
    await new Promise(r => setTimeout(r, 5000));
  }

  // Final screenshot
  await page.screenshot({ path: path.join(OUTPUT_DIR, 'debug-final.png') });

  // Save all captured requests
  fs.writeFileSync(CAPTURE_FILE, JSON.stringify(captured, null, 2), 'utf8');
  console.log(`\n--- Saved ${captured.length} captured requests to ${CAPTURE_FILE} ---`);

  // Filter apply-related requests (after the click)
  const applyKeywords = ['apply', 'chatbot', 'questionnaire', 'submit', 'answer', 'resume', 'job', 'candidat'];
  const applyRelated = captured
    .filter(r => r.timestamp >= preClickTimestamp)
    .filter(r => {
      const url = r.url.toLowerCase();
      return r.method !== 'GET' || applyKeywords.some(kw => url.includes(kw));
    });

  fs.writeFileSync(SUMMARY_FILE, JSON.stringify(applyRelated, null, 2), 'utf8');
  console.log(`Saved ${applyRelated.length} apply-related requests to ${SUMMARY_FILE}`);

  // Print summary
  console.log('\n=== APPLY-RELATED API CALLS ===\n');
  for (const req of applyRelated) {
    console.log(`${req.method} ${req.url}`);
    if (req.postData) {
      console.log(`  Body: ${req.postData.slice(0, 300)}`);
    }
    if (req.responseStatus) {
      console.log(`  Response: ${req.responseStatus}`);
    }
    console.log('');
  }

  await browser.close();
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
