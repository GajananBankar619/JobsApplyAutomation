// ABOUTME: Tests the direct API apply with questionnaire submission on real jobs.
// ABOUTME: Finds questionnaire jobs and applies via the NaukriDirectApply class.

import { chromium, type Request } from 'playwright';
import fs from 'node:fs';

const SESSION_PATH = 'data/sessions/naukri.json';
const APPLY_URL = 'https://www.naukri.com/cloudgateway-workflow/workflow-services/apply-workflow/v1/apply';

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

  // Search for SDET jobs
  console.log('Searching for SDET jobs...');
  await page.goto('https://www.naukri.com/sdet-jobs-in-pune?k=sdet&l=pune&experience=5', {
    waitUntil: 'domcontentloaded',
    timeout: 30000,
  });
  await page.waitForTimeout(5000);

  // Get job IDs
  const jobLinks = await page.evaluate(() => {
    const links = Array.from(document.querySelectorAll('a[href*="job-listings"]'));
    return links.slice(0, 30).map(a => {
      const href = (a as HTMLAnchorElement).href;
      const match = href.match(/-(\d{10,})/);
      return { url: href, jobId: match?.[1] ?? '', title: a.textContent?.trim().slice(0, 80) ?? '' };
    }).filter(j => j.jobId);
  });

  const seen = new Set<string>();
  const unique = jobLinks.filter(j => {
    if (seen.has(j.jobId)) return false;
    seen.add(j.jobId);
    return true;
  });

  console.log(`Found ${unique.length} unique jobs`);

  // Wait for token
  for (let i = 0; i < 10 && !token; i++) await page.waitForTimeout(1000);
  if (!token) {
    const cookies = await page.context().cookies();
    for (const c of cookies) {
      if (c.value.length > 100 && c.value.startsWith('eyJ')) { token = c.value; break; }
    }
  }
  console.log('Token:', token ? 'captured' : 'MISSING');

  // Test the full flow: initial call + questionnaire submission
  let tested = 0;
  const results: { jobId: string; title: string; result: string }[] = [];

  for (const job of unique) {
    if (tested >= 5) break;
    console.log(`\n--- Testing: ${job.jobId} — ${job.title} ---`);

    try {
      // Step 1: Initial apply call
      const initResult = await page.evaluate(async ({ url, jobId, tkn }) => {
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

      const data = JSON.parse(initResult.body);
      const jobResult = data.jobs?.[0];

      // Case: already applied
      if (data.applyStatus?.[job.jobId] === 409001) {
        console.log('  Already applied — skipping');
        continue;
      }

      // Case: immediate success (no questionnaire)
      if (jobResult?.status === 200) {
        console.log('  Direct apply (no questionnaire) — SUCCESS');
        results.push({ jobId: job.jobId, title: job.title, result: 'direct-success' });
        tested++;
        continue;
      }

      // Case: questionnaire
      if (jobResult?.questionnaire?.length) {
        const questions = jobResult.questionnaire;
        const sessionId = data.chatbotResponse?.conversation_session_id;
        console.log(`  Questionnaire: ${questions.length} questions, session: ${sessionId}`);

        if (!sessionId) {
          console.log('  ERROR: No session ID');
          results.push({ jobId: job.jobId, title: job.title, result: 'no-session-id' });
          tested++;
          continue;
        }

        // Resolve answers
        const answers: Record<string, string> = {};
        let allAnswered = true;
        for (const q of questions) {
          const answer = resolveAnswer(q);
          if (answer !== null) {
            answers[q.questionId] = answer;
            console.log(`    Q: "${q.questionName.slice(0, 50)}" -> "${answer}"`);
          } else if (q.isMandatory) {
            console.log(`    Q: "${q.questionName.slice(0, 50)}" -> UNANSWERED (mandatory)`);
            allAnswered = false;
          }
        }

        if (!allAnswered) {
          console.log('  SKIP: Unanswered mandatory questions');
          results.push({ jobId: job.jobId, title: job.title, result: 'unanswered-mandatory' });
          tested++;
          continue;
        }

        // Step 2: Submit with answers using the discovered format
        const submitResult = await page.evaluate(async ({ url, payload, tkn }) => {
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
            body: JSON.stringify(payload),
          });
          return { status: res.status, body: await res.text() };
        }, {
          url: APPLY_URL,
          payload: {
            strJobsarr: [job.jobId],
            logstr: '----F-0-1---',
            flowtype: 'submit',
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
            conversation_session_id: sessionId,
            applyData: {
              [job.jobId]: { answers },
            },
          },
          tkn: token,
        });

        const submitData = JSON.parse(submitResult.body);
        const submitJobResult = submitData.jobs?.[0];

        if (submitJobResult?.status === 200) {
          const quota = submitData.quotaDetails;
          console.log(`  QUESTIONNAIRE SUBMIT SUCCESS: ${submitJobResult.message}`);
          if (quota) console.log(`  Quota: ${quota.dailyApplied}/${quota.dailyQuota} daily`);
          results.push({ jobId: job.jobId, title: job.title, result: 'questionnaire-success' });
        } else if (submitJobResult?.questionnaire?.length) {
          console.log('  FAILED: questionnaire returned again (answers not accepted)');
          results.push({ jobId: job.jobId, title: job.title, result: 'questionnaire-rejected' });
        } else if (submitData.applyStatus?.[job.jobId] === 409001) {
          console.log('  Already applied (may have been applied by initial call)');
          results.push({ jobId: job.jobId, title: job.title, result: 'already-applied' });
        } else {
          console.log(`  UNEXPECTED: ${JSON.stringify(submitData).slice(0, 300)}`);
          results.push({ jobId: job.jobId, title: job.title, result: 'unexpected' });
        }
        tested++;
      } else {
        console.log(`  Unexpected initial response: ${JSON.stringify(jobResult).slice(0, 200)}`);
      }
    } catch (err) {
      console.log(`  Error: ${err}`);
    }

    await page.waitForTimeout(1500);
  }

  console.log('\n========== RESULTS ==========');
  for (const r of results) {
    console.log(`  ${r.jobId} | ${r.result} | ${r.title}`);
  }
  console.log(`\nTested: ${tested} jobs`);

  await browser.close();
}

// Simplified answer resolution (matches NaukriDirectApply logic)
function resolveAnswer(q: any): string | null {
  const options = q.answerOption ?? {};
  const hasOptions = Object.keys(options).length > 0;
  const qLower = q.questionName.toLowerCase();
  const cat = (q.category ?? '').toLowerCase();

  if (hasOptions) {
    // Yes/No
    if (qLower.includes('relocat') || qLower.includes('available') || qLower.includes('willing') || qLower.includes('ready to')) {
      for (const [id, text] of Object.entries(options)) {
        if ((text as string).toLowerCase().includes('yes')) return id;
      }
    }
    // Notice period
    if (qLower.includes('notice period') || cat.includes('notice')) {
      for (const [id, text] of Object.entries(options)) {
        if ((text as string).toLowerCase().includes('1 month')) return id;
      }
      for (const [id, text] of Object.entries(options)) {
        if ((text as string).toLowerCase().includes('30 days')) return id;
      }
    }
    // Experience ranges
    if (qLower.includes('experience') || qLower.includes('years') || cat.includes('exp')) {
      const years = q.prefillData?.[0] ? parseFloat(q.prefillData[0]) : 6;
      for (const [id, text] of Object.entries(options)) {
        const rangeMatch = (text as string).match(/(\d+)\s*-\s*(\d+)/);
        if (rangeMatch) {
          const [, low, high] = rangeMatch;
          if (years >= parseInt(low) && years <= parseInt(high)) return id;
        }
      }
      // Preferred fallback
      if (q.answerOptionsMetadata) {
        for (const [id, meta] of Object.entries(q.answerOptionsMetadata)) {
          if ((meta as any).preferred) return id;
        }
      }
    }
    // Fall back to preferred
    if (q.answerOptionsMetadata) {
      for (const [id, meta] of Object.entries(q.answerOptionsMetadata)) {
        if ((meta as any).preferred) return id;
      }
    }
    return Object.keys(options)[0];
  }

  // Text fields
  if (cat.includes('current_ctc') || qLower.includes('current ctc')) return '11';
  if (cat.includes('expected') || qLower.includes('expected ctc') || qLower.includes('expected annual')) return '17';
  if (cat.includes('notice') || qLower.includes('notice')) return '30 days';
  if (cat.includes('location') || qLower.includes('location')) return 'Pune';
  if (cat.includes('experience') || qLower.includes('experience') || qLower.includes('years')) {
    return q.prefillData?.[0] ?? '5';
  }
  if (qLower.includes('resign') || qLower.includes('last working')) return 'No, 30 days notice';

  return '5';
}

main().catch(err => { console.error(err); process.exit(1); });
