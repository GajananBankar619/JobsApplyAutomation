// ABOUTME: Finds a Naukri job that triggers the questionnaire flow for testing.
// ABOUTME: Calls the apply API on each search result to check if it returns a questionnaire.

import { chromium, type Request } from 'playwright';
import fs from 'node:fs';

const SESSION_PATH = 'data/sessions/naukri.json';

async function main() {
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

  // Capture access token
  let token = '';
  page.on('request', (req: Request) => {
    if (token) return;
    const auth = req.headers()['authorization'];
    if (auth?.startsWith('ACCESSTOKEN')) {
      token = auth.replace(/^ACCESSTOKEN\s*=\s*/, '').trim();
    }
  });

  // Go to search results for SDET jobs
  console.log('Searching for SDET jobs...');
  await page.goto('https://www.naukri.com/sdet-jobs-in-pune?k=sdet&l=pune&experience=5', {
    waitUntil: 'domcontentloaded',
    timeout: 30000,
  });
  await page.waitForTimeout(5000);

  console.log('Page URL:', page.url());

  // Get job IDs from search results
  const jobLinks = await page.evaluate(() => {
    const links = Array.from(document.querySelectorAll('a[href*="job-listings"]'));
    return links.slice(0, 20).map(a => {
      const href = (a as HTMLAnchorElement).href;
      const match = href.match(/-(\d{10,})/);
      return {
        url: href,
        jobId: match?.[1] ?? '',
        title: a.textContent?.trim().slice(0, 80) ?? '',
      };
    }).filter(j => j.jobId);
  });

  console.log(`Found ${jobLinks.length} job links`);

  // Deduplicate by jobId
  const seen = new Set<string>();
  const unique = jobLinks.filter(j => {
    if (seen.has(j.jobId)) return false;
    seen.add(j.jobId);
    return true;
  });

  console.log(`Unique jobs: ${unique.length}`);

  // Wait for token
  for (let i = 0; i < 10 && !token; i++) {
    await page.waitForTimeout(1000);
  }
  if (!token) {
    // Try extracting from cookies
    const cookies = await page.context().cookies();
    for (const c of cookies) {
      if (c.value.length > 100 && c.value.startsWith('eyJ')) {
        token = c.value;
        break;
      }
    }
  }
  console.log('Token captured:', token ? 'yes' : 'no');

  if (!token) {
    // Navigate to a job page to trigger an API call that carries the token
    if (unique.length > 0) {
      await page.goto(unique[0].url, { waitUntil: 'domcontentloaded', timeout: 15000 });
      await page.waitForTimeout(3000);
    }
  }
  console.log('Token captured:', token ? 'yes' : 'no');

  // Test each job via API to find one with a questionnaire
  const APPLY_URL = 'https://www.naukri.com/cloudgateway-workflow/workflow-services/apply-workflow/v1/apply';

  for (const job of unique.slice(0, 10)) {
    console.log(`\nTesting: ${job.jobId} — ${job.title}`);

    try {
      const result = await page.evaluate(async ({ url, jobId, tkn }) => {
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            appid: '121',
            systemid: 'jobseeker',
            clientid: 'd3skt0p',
            authorization: `ACCESSTOKEN = ${tkn}`,
          },
          body: JSON.stringify({
            strJobsarr: [jobId],
            logstr: '----F-0-1---',
            flowtype: 'show',
            crossdomain: true,
            jquery: 1,
            rdxMsgId: '',
            chatBotSDK: true,
            mandatory_skills: [],
            optional_skills: [],
            applyTypeId: '107',
            closebtn: 'y',
            applySrc: '----F-0-1---',
            sid: '',
            mid: '',
          }),
        });
        return { status: res.status, body: await res.text() };
      }, { url: APPLY_URL, jobId: job.jobId, tkn: token });

      const data = JSON.parse(result.body);
      const jobResult = data.jobs?.[0];

      if (jobResult?.questionnaire?.length) {
        console.log(`  >>> QUESTIONNAIRE FOUND! ${jobResult.questionnaire.length} questions`);
        console.log(`  >>> Job URL: ${job.url}`);
        console.log(`  >>> chatbotResponse session: ${data.chatbotResponse?.conversation_session_id}`);
        console.log(`  >>> chatbotResponse node: ${data.chatbotResponse?.currentNodeName}`);

        // Save this for later use
        fs.mkdirSync('data/debug', { recursive: true });
        fs.writeFileSync('data/debug/questionnaire-job.json', JSON.stringify({
          jobId: job.jobId,
          jobUrl: job.url,
          title: job.title,
          apiResponse: data,
        }, null, 2));
        console.log('  Saved to data/debug/questionnaire-job.json');
        break;
      } else if (jobResult?.status === 200) {
        console.log(`  Applied directly (no questionnaire) — skipping`);
      } else {
        console.log(`  Unexpected: ${JSON.stringify(jobResult).slice(0, 200)}`);
      }
    } catch (err) {
      console.log(`  Error: ${err}`);
    }

    await page.waitForTimeout(1000);
  }

  await browser.close();
}

main().catch(err => { console.error(err); process.exit(1); });
