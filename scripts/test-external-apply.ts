// ABOUTME: Tests the external ATS apply flow on jobs with the standard "Apply" button.
// ABOUTME: Runs against known external redirect jobs to validate form detection and filling.

process.env.LOG_LEVEL = 'debug';

import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { LinkedInApplyFlow } from '../src/scrapers/linkedin/LinkedInApplyFlow.js';

const EXTERNAL_JOBS = [
  {
    url: 'https://in.linkedin.com/jobs/view/senior-synthetics-qa-automation-developer-at-barclays-4498366478',
    id: '4498366478',
    title: 'Senior Synthetics QA Automation developer',
    company: 'Barclays',
  },
  {
    url: 'https://in.linkedin.com/jobs/view/automation-engineer-at-quest-global-4500656511',
    id: '4500656511',
    title: 'Automation Engineer',
    company: 'Quest Global',
  },
  {
    url: 'https://in.linkedin.com/jobs/view/senior-automation-engineer-at-trading-technologies-4483828391',
    id: '4483828391',
    title: 'Senior Automation Engineer',
    company: 'Trading Technologies',
  },
  {
    url: 'https://in.linkedin.com/jobs/view/senior-software-test-automation-engineer-at-lumilens-4499695269',
    id: '4499695269',
    title: 'Senior Software Test Automation Engineer',
    company: 'Lumilens',
  },
  {
    url: 'https://in.linkedin.com/jobs/view/test-automation-engineer-at-accenture-in-india-4500417706',
    id: '4500417706',
    title: 'Test Automation Engineer',
    company: 'Accenture in India',
  },
];

const SESSION_PATH = path.resolve('data/sessions/linkedin.json');
const RESUME_PATH = path.resolve('Gajanan_Bankar_Resume.pdf');

async function main() {
  const session = JSON.parse(fs.readFileSync(SESSION_PATH, 'utf8'));
  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    viewport: { width: 1366, height: 768 },
  });
  await context.addCookies(session.cookies);

  const results: Array<{ job: string; company: string; result: unknown }> = [];

  for (const job of EXTERNAL_JOBS) {
    console.log(`\n${'='.repeat(60)}`);
    console.log(`Testing: ${job.title} at ${job.company}`);
    console.log(`URL: ${job.url}`);
    console.log('='.repeat(60));

    const page = await context.newPage();
    const flow = new LinkedInApplyFlow(page);

    try {
      const result = await flow.apply(
        job.url,
        job.id,
        job.title,
        job.company,
        false,
        RESUME_PATH,
      );
      results.push({ job: job.title, company: job.company, result });
      console.log(`\nResult: ${JSON.stringify(result, null, 2)}`);
    } catch (err) {
      console.error(`Error: ${err}`);
      results.push({ job: job.title, company: job.company, result: { error: String(err) } });
    }

    // Close any extra tabs opened by external apply
    const pages = context.pages();
    for (let i = pages.length - 1; i >= 1; i--) {
      await pages[i].close().catch(() => {});
    }

    // Wait between jobs to avoid rate limiting
    await new Promise(r => setTimeout(r, 3000));
  }

  console.log('\n\n' + '='.repeat(60));
  console.log('SUMMARY');
  console.log('='.repeat(60));
  for (const r of results) {
    const res = r.result as Record<string, unknown>;
    const status = res.success ? 'SUCCESS' : `FAIL (${res.failReason ?? res.error ?? 'unknown'})`;
    console.log(`  ${r.company} — ${r.job}: ${status}`);
  }

  await browser.close();
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
