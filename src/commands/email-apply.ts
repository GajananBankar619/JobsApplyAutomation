// ABOUTME: Finds jobs that list an email address for applications in their description.
// ABOUTME: Extracts emails from job pages, exports to a separate file with draft email content.

import { loadConfig } from '../config/configLoader.js';
import { logger } from '../utils/logger.js';
import { resolveFromRoot } from '../utils/fileHelpers.js';
import { ApplicationStore } from '../tracker/store.js';
import { ApplicationStatus } from '../tracker/types.js';
import { browserManager } from '../browser/browserManager.js';
import { delay } from '../utils/rateLimit.js';
import { writeFile } from 'node:fs/promises';

export interface EmailApplyOptions {
  minScore?: number;
  max?: number;
}

const EMAIL_REGEX = /[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/g;

const IGNORED_EMAILS = new Set([
  'support@naukri.com',
  'info@naukri.com',
  'feedback@naukri.com',
  'help@naukri.com',
  'contact@naukri.com',
  'noreply@naukri.com',
  'no-reply@naukri.com',
]);

function extractEmails(text: string): string[] {
  const matches = text.match(EMAIL_REGEX) ?? [];
  const unique = [...new Set(matches.map(e => e.toLowerCase()))];
  return unique.filter(e => !IGNORED_EMAILS.has(e) && !e.endsWith('.png') && !e.endsWith('.jpg'));
}

function generateDraftEmail(jobTitle: string, company: string): string {
  return [
    `Subject: Application for ${jobTitle} — Gajanan Bankar`,
    ``,
    `Dear Hiring Team,`,
    ``,
    `I am writing to express my interest in the ${jobTitle} position at ${company}.`,
    ``,
    `I am a Test Automation Engineer with 6+ years of experience specializing in Playwright and TypeScript. I have built and maintained automation frameworks for large-scale enterprise applications, achieving 75% regression coverage, reducing CI pipeline feedback time by 40%, and mentoring teams on modern testing practices.`,
    ``,
    `Key skills: Playwright, TypeScript, JavaScript, Java, Selenium, REST Assured, Postman, Jenkins, TestNG, BDD/Cucumber, Agile/Scrum`,
    ``,
    `Please find my resume attached. I look forward to discussing how I can contribute to your team.`,
    ``,
    `Best regards,`,
    `Gajanan Bankar`,
    `+91-8605520825`,
    `gajananbankar1999@gmail.com`,
    `linkedin.com/in/gajanan-bankar-219237179`,
  ].join('\n');
}

export async function emailApply(options: EmailApplyOptions): Promise<void> {
  const config = await loadConfig();
  const minScore = options.minScore ?? 70;
  const maxJobs = options.max ?? 30;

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

  const emailJobs: Array<{
    title: string;
    company: string;
    location: string;
    matchScore: number;
    matchedSkills: string[];
    url: string;
    emails: string[];
    salary: string;
    experience: string;
  }> = [];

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

  logger.success(`Found ${emailJobs.length} job(s) with email addresses for direct application.`);

  // Export JSON
  const jsonPath = resolveFromRoot('data', 'email-apply-jobs.json');
  await writeFile(jsonPath, JSON.stringify(emailJobs, null, 2), 'utf-8');
  logger.success(`JSON exported: ${jsonPath}`);

  // Export readable text with draft emails
  const textPath = resolveFromRoot('data', 'email-apply-jobs.txt');
  const lines = emailJobs.map((j, i) => {
    const draft = generateDraftEmail(j.title, j.company);
    return [
      `${'='.repeat(60)}`,
      `${i + 1}. [Score: ${j.matchScore}%] ${j.title}`,
      `   Company:  ${j.company}`,
      `   Location: ${j.location}`,
      `   Salary:   ${j.salary || 'Not disclosed'}`,
      `   Skills:   ${j.matchedSkills.join(', ')}`,
      `   Job URL:  ${j.url}`,
      `   Email to: ${j.emails.join(', ')}`,
      ``,
      `   --- Draft Email ---`,
      draft.split('\n').map(line => `   ${line}`).join('\n'),
      ``,
    ].join('\n');
  });

  const header = `Email Apply Jobs — ${new Date().toLocaleDateString()}\nJobs that accept applications via email\n`;
  await writeFile(textPath, header + '\n' + lines.join('\n'), 'utf-8');
  logger.success(`Readable list with draft emails: ${textPath}`);
  logger.info(`\nOpen ${textPath} to copy-paste the draft emails and send with your resume attached.`);
}
