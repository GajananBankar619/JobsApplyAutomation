// ABOUTME: Captures the full chatbot conversation API protocol by monitoring network traffic.
// ABOUTME: Opens a questionnaire job, clicks Apply, then pauses for manual chatbot interaction.

import { chromium, type Request, type Response } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const SESSION_PATH = path.resolve('data/sessions/naukri.json');
const OUTPUT_DIR = path.resolve('data/debug');

const JOB_URL = process.argv[2];
if (!JOB_URL) {
  console.error('Usage: npx tsx scripts/debug-chatbot-conversation.ts <naukri-job-url>');
  process.exit(1);
}

interface ApiCall {
  seq: number;
  url: string;
  method: string;
  postData: string | null;
  requestHeaders: Record<string, string>;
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

  const INTERESTING_PATTERNS = [
    'apply', 'chatbot', 'workflow', 'conversation', 'questionnaire',
    'submit', 'answer', 'neo', 'saveApply',
  ];

  page.on('request', (request: Request) => {
    const type = request.resourceType();
    if (type !== 'xhr' && type !== 'fetch') return;
    const url = request.url();
    if (!url.includes('naukri.com')) return;

    const isInteresting = INTERESTING_PATTERNS.some(p => url.toLowerCase().includes(p));
    const isPost = request.method() === 'POST' || request.method() === 'PUT';
    if (!isInteresting && !isPost) return;

    seq++;
    const headers = request.headers();
    allCalls.push({
      seq,
      url,
      method: request.method(),
      postData: request.postData(),
      requestHeaders: {
        authorization: headers['authorization'] ?? '',
        'content-type': headers['content-type'] ?? '',
        appid: headers['appid'] ?? '',
        systemid: headers['systemid'] ?? '',
        clientid: headers['clientid'] ?? '',
      },
      timestamp: Date.now(),
      phase: currentPhase,
    });
    console.log(`[${currentPhase}] #${seq} ${request.method()} ${url.split('?')[0]}`);
    if (request.postData()) {
      const body = request.postData()!;
      console.log(`  BODY: ${body.slice(0, 400)}`);
    }
  });

  page.on('response', async (response: Response) => {
    const request = response.request();
    const type = request.resourceType();
    if (type !== 'xhr' && type !== 'fetch') return;
    const url = request.url();
    if (!url.includes('naukri.com')) return;

    const entry = allCalls.find(r => r.url === url && !r.responseStatus);
    if (!entry) return;

    entry.responseStatus = response.status();
    try {
      const text = await response.text();
      entry.responseBody = text;
      console.log(`  RESPONSE (${response.status()}): ${text.slice(0, 400)}`);

      // Parse chatbot-specific fields for visibility
      if (text.includes('conversation_session_id') || text.includes('currentNodeName')) {
        try {
          const parsed = JSON.parse(text);
          const cb = parsed.chatbotResponse ?? parsed;
          if (cb.currentNodeName) {
            console.log(`  >>> CHATBOT NODE: ${cb.currentNodeName} (conversation: ${cb.currentConversationName})`);
            console.log(`  >>> SESSION: ${cb.conversation_session_id}`);
            console.log(`  >>> LEAF: ${cb.isLeafNode} | COMMITTED: ${cb.dataCommitted}`);
            if (cb.speechResponse) {
              for (const sr of cb.speechResponse) {
                console.log(`  >>> SPEECH: "${sr.response?.slice(0, 120)}"`);
              }
            }
            if (cb.options?.length) {
              console.log(`  >>> OPTIONS: ${cb.options.map((o: any) => o.name).join(', ')}`);
            }
            if (cb.applyData) {
              console.log(`  >>> APPLY DATA: ${JSON.stringify(cb.applyData).slice(0, 300)}`);
            }
          }
        } catch {}
      }
    } catch {}
  });

  page.on('websocket', (ws) => {
    console.log(`\n[WS] Opened: ${ws.url()}`);
    ws.on('framesent', (data) => {
      console.log(`[WS-OUT] ${String(data.payload).slice(0, 500)}`);
    });
    ws.on('framereceived', (data) => {
      console.log(`[WS-IN] ${String(data.payload).slice(0, 500)}`);
    });
    ws.on('close', () => console.log(`[WS] Closed: ${ws.url()}`));
  });

  console.log(`\nNavigating to: ${JOB_URL}`);
  await page.goto(JOB_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(3000);

  currentPhase = 'apply-click';
  console.log('\n========== CLICKING APPLY ==========');
  const btn = await page.$('button#apply-button');
  if (!btn) {
    console.error('No apply button found');
    await browser.close();
    return;
  }
  await btn.click();
  await page.waitForTimeout(3000);

  currentPhase = 'chatbot-interaction';
  console.log('\n========== CHATBOT IS OPEN ==========');
  console.log('>>> NOW MANUALLY ANSWER THE CHATBOT QUESTIONS <<<');
  console.log('>>> All API calls are being captured. <<<');
  console.log('>>> Press Ctrl+C when done, or the script will auto-save after 120s. <<<\n');

  // Wait up to 120 seconds for the user to interact with the chatbot
  for (let t = 0; t < 120; t++) {
    await page.waitForTimeout(1000);

    // Check if the apply confirmation page loaded (success indicator)
    const url = page.url();
    if (url.includes('saveApply') || url.includes('myapply')) {
      console.log('\n>>> DETECTED APPLY SUCCESS PAGE — stopping capture. <<<');
      break;
    }

    // Check if chatbot closed (application may have completed)
    const chatbotVisible = await page.evaluate(() => {
      const modal = document.querySelector('div.chatbot_Modal, div[class*="chatbot"], div[class*="apply-modal"]');
      return modal ? (modal as HTMLElement).offsetParent !== null : false;
    }).catch(() => false);

    if (t > 10 && !chatbotVisible) {
      console.log('\n>>> Chatbot modal appears to have closed — stopping capture. <<<');
      break;
    }

    if (t % 15 === 0 && t > 0) {
      console.log(`  ... waiting (${t}s elapsed, ${allCalls.length} API calls captured)`);
    }
  }

  // Filter to interesting calls only
  const chatbotCalls = allCalls.filter(c =>
    c.phase !== 'page-load' ||
    INTERESTING_PATTERNS.some(p => c.url.toLowerCase().includes(p))
  );

  // Save full capture
  const outputFile = path.join(OUTPUT_DIR, 'chatbot-conversation-capture.json');
  fs.writeFileSync(outputFile, JSON.stringify(chatbotCalls, null, 2), 'utf8');
  console.log(`\nSaved ${chatbotCalls.length} API calls to ${outputFile}`);

  // Print summary of the conversation flow
  console.log('\n========== CONVERSATION FLOW SUMMARY ==========');
  for (const call of chatbotCalls) {
    const shortUrl = call.url.split('naukri.com')[1]?.split('?')[0] ?? call.url;
    console.log(`\n#${call.seq} [${call.phase}] ${call.method} ${shortUrl}`);
    if (call.postData) {
      try {
        const body = JSON.parse(call.postData);
        // Show key fields
        const keys = Object.keys(body);
        console.log(`  Payload keys: ${keys.join(', ')}`);
        if (body.flowtype) console.log(`  flowtype: ${body.flowtype}`);
        if (body.conversation_session_id) console.log(`  session: ${body.conversation_session_id}`);
        if (body.currentNodeName) console.log(`  node: ${body.currentNodeName}`);
        if (body.answer !== undefined) console.log(`  answer: ${JSON.stringify(body.answer)}`);
        if (body.questionnaire) console.log(`  questionnaire: ${JSON.stringify(body.questionnaire).slice(0, 200)}`);
      } catch {
        console.log(`  Payload: ${call.postData.slice(0, 200)}`);
      }
    }
    console.log(`  Response: ${call.responseStatus} (${(call.responseBody?.length ?? 0)} bytes)`);
  }

  await page.screenshot({ path: path.join(OUTPUT_DIR, 'chatbot-final-state.png') });
  await browser.close();
}

main().catch(err => { console.error(err); process.exit(1); });
