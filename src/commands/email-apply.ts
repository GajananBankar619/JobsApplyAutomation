// ABOUTME: Finds jobs with email addresses in descriptions and generates personalized emails.
// ABOUTME: Opens pre-composed Gmail drafts in browser — user just attaches resume and sends.

import { loadConfig } from '../config/configLoader.js';
import { logger } from '../utils/logger.js';
import { resolveFromRoot } from '../utils/fileHelpers.js';
import { ApplicationStore } from '../tracker/store.js';
import { ApplicationStatus } from '../tracker/types.js';
import { browserManager } from '../browser/browserManager.js';
import { delay } from '../utils/rateLimit.js';
import { writeFile } from 'node:fs/promises';
import { exec } from 'node:child_process';

export interface EmailApplyOptions {
  minScore?: number;
  max?: number;
  open?: boolean;
}

const EMAIL_REGEX = /[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/g;

const IGNORED_EMAILS = new Set([
  'support@naukri.com', 'info@naukri.com', 'feedback@naukri.com',
  'help@naukri.com', 'contact@naukri.com', 'noreply@naukri.com',
  'no-reply@naukri.com', 'grievances@naukri.com', 'abuse@naukri.com',
]);

function extractEmails(text: string): string[] {
  const matches = text.match(EMAIL_REGEX) ?? [];
  const unique = [...new Set(matches.map(e => e.toLowerCase()))];
  return unique.filter(e =>
    !IGNORED_EMAILS.has(e) &&
    !e.endsWith('.png') &&
    !e.endsWith('.jpg') &&
    !e.endsWith('.gif') &&
    !e.includes('naukri.com') &&
    !e.includes('example.com')
  );
}

function pickRelevantHook(matchedSkills: string[], jobTitle: string): string {
  const title = jobTitle.toLowerCase();

  if (matchedSkills.includes('playwright') && matchedSkills.includes('typescript')) {
    return 'In my current role, I built a Playwright + TypeScript automation framework from scratch that now covers 75% of regression tests and cut CI pipeline feedback time by 40%. That framework runs 500+ tests across 3 browsers in under 12 minutes.';
  }
  if (matchedSkills.includes('playwright')) {
    return 'I designed a Playwright-based cross-browser automation framework that reduced regression execution time by 30% and currently handles 500+ end-to-end test cases across Chromium, Firefox, and WebKit.';
  }
  if (matchedSkills.includes('selenium') && matchedSkills.includes('java')) {
    return 'I built and maintained a Selenium + Java hybrid framework covering 15+ healthcare modules, and later migrated key flows to Playwright — reducing test maintenance by 40% while keeping 100% coverage.';
  }
  if (matchedSkills.includes('api-testing') || matchedSkills.includes('rest-assured')) {
    return 'I built intelligent API test suites using REST Assured and Postman that validate 200+ backend endpoints, catching integration bugs before they reach staging — which cut our post-release defect rate significantly.';
  }
  if (title.includes('lead') || title.includes('senior') || title.includes('manager')) {
    return 'Beyond hands-on automation, I have mentored 3+ engineers on Playwright adoption and test strategy, expanding our team\'s automation coverage from 30% to 75% in under a year.';
  }
  return 'In my 6+ years building test automation for enterprise applications, I have consistently delivered measurable results — 75% regression coverage, 40% faster CI pipelines, and 30% reduction in test execution time.';
}

function pickClosingHook(company: string): string {
  const hooks = [
    `I have been following ${company}'s work and am genuinely excited about the opportunity to bring my automation expertise to your engineering team.`,
    `What excites me about ${company} is the chance to solve testing challenges at scale — that is exactly where I do my best work.`,
    `I would welcome the opportunity to discuss how my experience building robust automation frameworks can directly benefit ${company}'s delivery velocity.`,
  ];
  const idx = company.length % hooks.length;
  return hooks[idx];
}

interface EmailJobData {
  title: string;
  company: string;
  location: string;
  matchScore: number;
  matchedSkills: string[];
  url: string;
  emails: string[];
  salary: string;
  experience: string;
  description: string;
}

function generateEmail(job: EmailJobData): { subject: string; body: string } {
  const hook = pickRelevantHook(job.matchedSkills, job.title);
  const closing = pickClosingHook(job.company);
  const skillsLine = job.matchedSkills.length > 0
    ? job.matchedSkills.map(s => s.charAt(0).toUpperCase() + s.slice(1).replace(/-/g, ' ')).join(', ')
    : 'Playwright, TypeScript, Selenium, REST Assured, Jenkins';

  const subject = `${job.title} — Gajanan Bankar | 6+ Yrs Playwright & Test Automation`;

  const body = [
    `Hi,`,
    ``,
    `I came across the ${job.title} role at ${job.company} and wanted to reach out directly.`,
    ``,
    hook,
    ``,
    `Here is a quick snapshot of what I bring:`,
    ``,
    `  - 6+ years building test automation frameworks for enterprise applications`,
    `  - Core stack: ${skillsLine}`,
    `  - Reduced CI pipeline feedback time by 40% through parallel Playwright execution`,
    `  - Achieved 75% regression automation coverage across multiple projects`,
    `  - Mentored team members on Playwright adoption and modern testing patterns`,
    `  - Certified: Claude Certified Architect - Foundations`,
    ``,
    closing,
    ``,
    `I have attached my resume for your review. Happy to jump on a quick call at your convenience.`,
    ``,
    `Best regards,`,
    `Gajanan Bankar`,
    `+91 8605520825`,
    `gajananbankar1999@gmail.com`,
    `linkedin.com/in/gajanan-bankar-219237179`,
  ].join('\n');

  return { subject, body };
}

function openGmailCompose(to: string, subject: string, body: string): void {
  const encodedSubject = encodeURIComponent(subject);
  const encodedBody = encodeURIComponent(body);
  const gmailUrl = `https://mail.google.com/mail/?view=cm&fs=1&to=${to}&su=${encodedSubject}&body=${encodedBody}`;
  exec(`start "" "${gmailUrl}"`, (err) => {
    if (err) logger.debug(`Failed to open Gmail: ${err.message}`);
  });
}

export async function emailApply(options: EmailApplyOptions): Promise<void> {
  const config = await loadConfig();
  const minScore = options.minScore ?? 70;
  const maxJobs = options.max ?? 30;
  const shouldOpen = options.open ?? true;

  const store = new ApplicationStore(resolveFromRoot(config.paths.applicationsDb));
  await store.load();

  const allRecords = await store.getAll();
  const candidates = allRecords
    .filter(r =>
      r.status !== ApplicationStatus.APPLIED &&
      r.matchScore >= minScore
    )
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, maxJobs);

  if (candidates.length === 0) {
    logger.warn(`No jobs with score >= ${minScore}% found. Run "scrape" and "match" first.`);
    return;
  }

  logger.info(`Scanning ${candidates.length} job(s) with score >= ${minScore}% for email addresses...`);

  const sessionPath = resolveFromRoot(config.paths.sessionsDir, 'naukri.json');
  await browserManager.launch({ headless: true, sessionPath });
  const page = await browserManager.newPage();

  const emailJobs: EmailJobData[] = [];

  try {
    for (const job of candidates) {
      try {
        await page.goto(job.url, { waitUntil: 'domcontentloaded', timeout: 20000 });

        for (let tick = 0; tick < 8; tick++) {
          await delay(1500);
          const bodyLen = await page.locator('body').evaluate(el => (el as HTMLElement).innerText?.length ?? 0);
          if (bodyLen > 500) break;
        }

        const pageText = await page.locator('body').evaluate(el => (el as HTMLElement).innerText ?? '');
        const emails = extractEmails(pageText);

        if (emails.length > 0) {
          emailJobs.push({
            title: job.title,
            company: job.company,
            location: job.location,
            matchScore: job.matchScore,
            matchedSkills: job.matchedSkills,
            url: job.url,
            emails,
            salary: job.salary,
            experience: job.experience,
            description: pageText.slice(0, 500),
          });
          logger.info(`  [EMAIL] ${job.title} at ${job.company} (score: ${job.matchScore}) — ${emails.join(', ')}`);
        }
      } catch (err) {
        logger.debug(`Error scanning ${job.company}: ${err instanceof Error ? err.message : err}`);
      }

      await delay(1000 + Math.random() * 1000);
    }
  } finally {
    await browserManager.close();
  }

  if (emailJobs.length === 0) {
    logger.info('No jobs with email addresses found in descriptions.');
    return;
  }

  logger.success(`Found ${emailJobs.length} job(s) with email addresses.`);

  // Export JSON
  const jsonPath = resolveFromRoot('data', 'email-apply-jobs.json');
  await writeFile(jsonPath, JSON.stringify(emailJobs, null, 2), 'utf-8');

  // Export readable text with personalized emails
  const textPath = resolveFromRoot('data', 'email-apply-jobs.txt');
  const sections: string[] = [];

  for (let i = 0; i < emailJobs.length; i++) {
    const job = emailJobs[i];
    const { subject, body } = generateEmail(job);

    sections.push([
      `${'='.repeat(70)}`,
      `JOB ${i + 1} of ${emailJobs.length}  |  Match Score: ${job.matchScore}%`,
      `${'='.repeat(70)}`,
      ``,
      `Position:  ${job.title}`,
      `Company:   ${job.company}`,
      `Location:  ${job.location}`,
      `Salary:    ${job.salary || 'Not disclosed'}`,
      `Job URL:   ${job.url}`,
      `Send to:   ${job.emails.join(', ')}`,
      ``,
      `${'~'.repeat(70)}`,
      `SUBJECT: ${subject}`,
      `${'~'.repeat(70)}`,
      ``,
      body,
      ``,
      `[Remember: Attach Gajanan_Bankar_Resume.pdf before sending]`,
      ``,
    ].join('\n'));
  }

  const header = [
    `EMAIL APPLICATION LIST`,
    `Generated: ${new Date().toLocaleString()}`,
    `Total: ${emailJobs.length} job(s) with email addresses`,
    `Min Score: ${minScore}%`,
    ``,
    `Instructions:`,
    `  1. Each email below is personalized for the specific job`,
    `  2. Copy the subject and body, or use the Gmail compose links`,
    `  3. ALWAYS attach your resume before sending`,
    `  4. Review and tweak if needed — these are drafts, not final`,
    ``,
  ].join('\n');

  await writeFile(textPath, header + '\n' + sections.join('\n'), 'utf-8');
  logger.success(`Emails exported: ${textPath}`);

  // Open Gmail compose for each job
  if (shouldOpen) {
    logger.info('Opening Gmail compose windows...');
    for (const job of emailJobs) {
      const { subject, body } = generateEmail(job);
      const to = job.emails[0];
      openGmailCompose(to, subject, body);
      logger.info(`  Opened compose for: ${job.company} -> ${to}`);
      await delay(2000);
    }
    logger.success(`Opened ${emailJobs.length} Gmail compose window(s).`);
    logger.info('Attach your resume (Gajanan_Bankar_Resume.pdf) to each email and hit Send.');
  }
}
