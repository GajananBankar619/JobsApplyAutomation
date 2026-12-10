// ABOUTME: Runs the existing chatbot handler on a job while capturing all network traffic.
// ABOUTME: Discovers the chatbot conversation API protocol by watching what the UI sends per step.

import { chromium, type Request, type Response } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const SESSION_PATH = path.resolve('data/sessions/naukri.json');
const OUTPUT_DIR = path.resolve('data/debug');

const JOB_URL = process.argv[2];
if (!JOB_URL) {
  console.error('Usage: npx tsx scripts/capture-chatbot-flow.ts <naukri-job-url>');
  process.exit(1);
}

interface ApiCall {
  seq: number;
  url: string;
  shortUrl: string;
  method: string;
  postData: string | null;
  timestamp: number;
  responseStatus?: number;
  responseBody?: string;
  phase: string;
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
  const allCalls: ApiCall[] = [];
  let seq = 0;
  let currentPhase = 'page-load';

  page.on('request', (request: Request) => {
    const type = request.resourceType();
    if (type !== 'xhr' && type !== 'fetch') return;
    const url = request.url();
    if (!url.includes('naukri.com')) return;
    if (url.includes('akam/') || url.includes('logs.naukri.com') || url.includes('google')) return;

    seq++;
    const shortUrl = url.split('naukri.com')[1]?.split('?')[0] ?? url;
    allCalls.push({
      seq,
      url,
      shortUrl,
      method: request.method(),
      postData: request.postData(),
      timestamp: Date.now(),
      phase: currentPhase,
    });
    console.log(`\n[${currentPhase}] #${seq} ${request.method()} ${shortUrl}`);
    if (request.postData()) {
      const body = request.postData()!;
      // Pretty-print JSON payloads
      try {
        const parsed = JSON.parse(body);
        const keys = Object.keys(parsed);
        console.log(`  Keys: ${keys.join(', ')}`);
        // Show specific interesting fields
        if (parsed.flowtype) console.log(`  flowtype: "${parsed.flowtype}"`);
        if (parsed.conversation_session_id) console.log(`  session: ${parsed.conversation_session_id}`);
        if (parsed.currentNodeName) console.log(`  node: ${parsed.currentNodeName}`);
        if (parsed.text !== undefined) console.log(`  text: "${parsed.text}"`);
        if (parsed.selectedOption !== undefined) console.log(`  selectedOption: "${parsed.selectedOption}"`);
        if (parsed.answer !== undefined) console.log(`  answer: ${JSON.stringify(parsed.answer)}`);
        if (parsed.questionnaire) console.log(`  questionnaire: ${JSON.stringify(parsed.questionnaire).slice(0, 200)}`);
        if (parsed.chatBotSDK !== undefined) console.log(`  chatBotSDK: ${parsed.chatBotSDK}`);
        if (parsed.strJobsarr) console.log(`  strJobsarr: ${JSON.stringify(parsed.strJobsarr)}`);
        // Print full body if it looks chatbot-related
        if (body.includes('conversation') || body.includes('chatbot') || body.includes('apply') || body.includes('node')) {
          console.log(`  FULL BODY: ${body.slice(0, 1000)}`);
        }
      } catch {
        console.log(`  Body: ${body.slice(0, 300)}`);
      }
    }
  });

  page.on('response', async (response: Response) => {
    const request = response.request();
    const type = request.resourceType();
    if (type !== 'xhr' && type !== 'fetch') return;
    const url = request.url();
    if (!url.includes('naukri.com')) return;
    if (url.includes('akam/') || url.includes('logs.naukri.com')) return;

    const entry = [...allCalls].reverse().find(r => r.url === url && !r.responseStatus);
    if (!entry) return;

    entry.responseStatus = response.status();
    try {
      const text = await response.text();
      entry.responseBody = text;

      // Show chatbot-related responses in detail
      if (text.includes('conversation_session_id') || text.includes('currentNodeName') ||
          text.includes('questionnaire') || text.includes('apply')) {
        console.log(`  RESPONSE (${response.status()}):`);
        try {
          const parsed = JSON.parse(text);
          if (parsed.chatbotResponse) {
            const cb = parsed.chatbotResponse;
            console.log(`    node: ${cb.currentNodeName} | leaf: ${cb.isLeafNode} | committed: ${cb.dataCommitted}`);
            console.log(`    session: ${cb.conversation_session_id}`);
            if (cb.speechResponse) {
              for (const sr of cb.speechResponse) {
                console.log(`    speech: "${sr.response?.slice(0, 120)}"`);
              }
            }
            if (cb.options?.length) {
              console.log(`    options: ${cb.options.map((o: any) => `${o.name}(${o.value})`).join(', ')}`);
            }
            if (cb.input) {
              console.log(`    input: type=${cb.input.type} name="${cb.input.name}"`);
            }
            if (cb.applyData) {
              console.log(`    applyData: ${JSON.stringify(cb.applyData).slice(0, 300)}`);
            }
          }
          if (parsed.jobs?.[0]?.status === 200) {
            console.log(`    >>> APPLY SUCCESS: ${parsed.jobs[0].message}`);
          }
          if (parsed.jobs?.[0]?.questionnaire?.length) {
            console.log(`    >>> QUESTIONNAIRE: ${parsed.jobs[0].questionnaire.length} questions`);
          }
        } catch {}
      }
    } catch {}
  });

  console.log(`Navigating to: ${JOB_URL}`);
  await page.goto(JOB_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(3000);

  // Check if job page loaded
  const applyBtn = await page.$('button#apply-button');
  if (!applyBtn) {
    console.error('No apply button found on page');
    await browser.close();
    return;
  }

  currentPhase = 'click-apply';
  console.log('\n========== CLICKING APPLY BUTTON ==========');
  await applyBtn.click();
  await page.waitForTimeout(4000);

  // Check if chatbot appeared
  currentPhase = 'chatbot-step';
  let stepNum = 0;

  for (let step = 0; step < 20; step++) {
    stepNum++;
    currentPhase = `chatbot-step-${stepNum}`;
    console.log(`\n========== CHATBOT STEP ${stepNum} ==========`);

    // Wait a moment for the UI to settle
    await page.waitForTimeout(1500);

    // Take screenshot
    await page.screenshot({ path: path.join(OUTPUT_DIR, `chatbot-step-${stepNum}.png`) });

    // Check if chatbot modal is present
    const modalPresent = await page.evaluate(() => {
      const modal = document.querySelector('div.chatbot_Modal, div[class*="chatbot"], div[class*="apply-modal"]');
      return modal ? (modal as HTMLElement).offsetParent !== null : false;
    }).catch(() => false);

    if (!modalPresent) {
      console.log('Chatbot modal not visible — checking for success...');
      const url = page.url();
      if (url.includes('saveApply') || url.includes('myapply')) {
        console.log('>>> SUCCESS: Redirected to apply confirmation page');
      }
      break;
    }

    // Fill any visible text inputs
    const textInputs = await page.$$('div.chatbot_Modal input[type="text"], div.chatbot_Modal textarea, div[class*="chatbot"] input[type="text"], div[class*="chatbot"] textarea');
    for (const input of textInputs) {
      if (await input.isVisible().catch(() => false)) {
        const val = await input.inputValue().catch(() => '');
        if (!val.trim()) {
          // Figure out what to put based on the placeholder
          const placeholder = await input.getAttribute('placeholder') ?? '';
          const parentText = await input.evaluate(el => {
            let p = el.parentElement;
            for (let i = 0; i < 5 && p; i++) { p = p.parentElement; }
            return p?.textContent?.slice(0, 200) ?? '';
          }).catch(() => '');

          let answer = '6';
          const ctx = (placeholder + parentText).toLowerCase();
          if (ctx.includes('ctc') || ctx.includes('salary') || ctx.includes('lacs') || ctx.includes('lakhs')) {
            answer = ctx.includes('expected') ? '17' : '11';
          } else if (ctx.includes('notice') || ctx.includes('join')) {
            answer = '30 days';
          } else if (ctx.includes('location')) {
            answer = 'Pune';
          } else if (ctx.includes('resign') || ctx.includes('last working')) {
            answer = 'No, 30 days notice';
          }

          console.log(`  Filling input (placeholder: "${placeholder}") with "${answer}"`);
          await input.fill(answer);
          await page.waitForTimeout(500);
        }
      }
    }

    // Fill radio buttons — just click the first visible option
    const radioOptions = await page.$$('div.chatbot_Modal input[type="radio"], div[class*="chatbot"] input[type="radio"]');
    if (radioOptions.length > 0) {
      for (const radio of radioOptions) {
        if (await radio.isVisible().catch(() => false)) {
          const label = await radio.evaluate(el => el.parentElement?.textContent?.trim() ?? '').catch(() => '');
          if (label.toLowerCase().includes('yes')) {
            console.log(`  Clicking radio: "${label}"`);
            await radio.click();
            break;
          }
        }
      }
    }

    // Look for chatbot option buttons (the pill-style buttons like "Yes", "No")
    const pillButtons = await page.$$('div.chatbot_Modal div[class*="pb_"], div[class*="chatbot"] div[class*="pb_"], div[class*="chatbot"] div[class*="option"]');
    for (const btn of pillButtons) {
      if (await btn.isVisible().catch(() => false)) {
        const text = await btn.textContent().catch(() => '') ?? '';
        if (text.trim()) {
          console.log(`  Clicking pill button: "${text.trim()}"`);
          await btn.click();
          await page.waitForTimeout(1000);
          break;
        }
      }
    }

    // Find and click Next/Submit/Send button
    const buttons = await page.$$('div.chatbot_Modal button, div[class*="chatbot"] button, div[class*="apply-modal"] button');
    let clickedAction = false;
    for (const btn of buttons) {
      if (!(await btn.isVisible().catch(() => false))) continue;
      const text = (await btn.textContent() ?? '').trim().toLowerCase();
      if (text.includes('next') || text.includes('submit') || text.includes('send') || text.includes('apply') || text.includes('continue')) {
        console.log(`  Clicking action button: "${text}"`);
        await btn.click();
        clickedAction = true;
        await page.waitForTimeout(2000);

        if (text.includes('submit') || text.includes('apply')) {
          console.log('>>> Submit/Apply clicked — waiting for completion...');
          await page.waitForTimeout(3000);
        }
        break;
      }
    }

    if (!clickedAction) {
      // Try the send icon (SVG icon button) — chatbot text inputs often have a send icon
      const sendIcon = await page.$('div.chatbot_Modal button[class*="send"], div[class*="chatbot"] button[class*="send"], div[class*="chatbot"] svg[class*="send"]');
      if (sendIcon && await sendIcon.isVisible().catch(() => false)) {
        console.log('  Clicking send icon');
        await sendIcon.click();
        await page.waitForTimeout(2000);
      } else {
        // Try pressing Enter on the last filled input
        const lastInput = textInputs[textInputs.length - 1];
        if (lastInput && await lastInput.isVisible().catch(() => false)) {
          console.log('  Pressing Enter on input');
          await lastInput.press('Enter');
          await page.waitForTimeout(2000);
        } else {
          console.log('  No action button found — trying keyboard Enter');
          await page.keyboard.press('Enter');
          await page.waitForTimeout(2000);
        }
      }
    }
  }

  // Filter to chatbot-related calls
  const relevantCalls = allCalls.filter(c =>
    c.shortUrl.includes('apply') || c.shortUrl.includes('chatbot') ||
    c.shortUrl.includes('workflow') || c.shortUrl.includes('conversation') ||
    c.shortUrl.includes('submit') || c.shortUrl.includes('saveApply')
  );

  // Save full capture and filtered
  fs.writeFileSync(
    path.join(OUTPUT_DIR, 'chatbot-full-capture.json'),
    JSON.stringify(allCalls, null, 2),
  );
  fs.writeFileSync(
    path.join(OUTPUT_DIR, 'chatbot-relevant-calls.json'),
    JSON.stringify(relevantCalls, null, 2),
  );

  console.log(`\n========== SUMMARY ==========`);
  console.log(`Total API calls: ${allCalls.length}`);
  console.log(`Relevant calls: ${relevantCalls.length}`);
  console.log(`Steps completed: ${stepNum}`);

  console.log('\n========== RELEVANT API FLOW ==========');
  for (const call of relevantCalls) {
    console.log(`\n#${call.seq} [${call.phase}] ${call.method} ${call.shortUrl}`);
    if (call.postData) console.log(`  Body: ${call.postData.slice(0, 500)}`);
    console.log(`  Response: ${call.responseStatus} (${(call.responseBody?.length ?? 0)} bytes)`);
    if (call.responseBody && call.responseBody.includes('currentNodeName')) {
      try {
        const data = JSON.parse(call.responseBody);
        const cb = data.chatbotResponse ?? data;
        if (cb.currentNodeName) {
          console.log(`  Node: ${cb.currentNodeName} | Leaf: ${cb.isLeafNode} | Committed: ${cb.dataCommitted}`);
        }
      } catch {}
    }
  }

  await browser.close();
}

main().catch(err => { console.error(err); process.exit(1); });
