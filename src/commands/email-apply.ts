// ABOUTME: Finds jobs with email addresses in descriptions and generates personalized emails.
// ABOUTME: Opens pre-composed Gmail drafts in browser — user just attaches resume and sends.

import { loadConfig } from '../config/configLoader.js';
import type { AppConfig } from '../config/types.js';
import { logger } from '../utils/logger.js';
import { resolveFromRoot } from '../utils/fileHelpers.js';
import { ApplicationStore } from '../tracker/store.js';
import { ApplicationStatus } from '../tracker/types.js';
import { browserManager } from '../browser/browserManager.js';
import { delay } from '../utils/rateLimit.js';
import { writeFile } from 'node:fs/promises';
import { sendEmail, loadEmailCredentials } from '../utils/emailSender.js';

export interface EmailApplyOptions {
  minScore?: number;
  max?: number;
  open?: boolean;
  send?: boolean;
  recent?: boolean;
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
  jobId: string;
}

function generateEmail(job: EmailJobData, config: AppConfig): { subject: string; body: string } {
  const { user } = config;
  const fullName = `${user.firstName} ${user.lastName}`;
  const hook = pickRelevantHook(job.matchedSkills, job.title);
  const closing = pickClosingHook(job.company);
  const skillsLine = job.matchedSkills.length > 0
    ? job.matchedSkills.map(s => s.charAt(0).toUpperCase() + s.slice(1).replace(/-/g, ' ')).join(', ')
    : 'Playwright, TypeScript, Selenium, REST Assured, Jenkins';

  const subject = `${job.title} — ${fullName} | ${user.experienceYears}+ Yrs Playwright & Test Automation`;

  const body = [
    `Hi,`,
    ``,
    `I came across the ${job.title} role at ${job.company} and wanted to reach out directly.`,
    ``,
    hook,
    ``,
    `Here is a quick snapshot of what I bring:`,
    ``,
    `  - ${user.experienceYears}+ years building test automation frameworks for enterprise applications`,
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
    fullName,
    `+91 ${user.phone}`,
    user.email,
    user.linkedinUrl.replace(/^https?:\/\//, ''),
  ].join('\n');

  return { subject, body };
}


export async function emailApply(options: EmailApplyOptions): Promise<void> {
  const config = await loadConfig();
  const minScore = options.minScore ?? 70;
  const maxJobs = options.max ?? 30;
  const shouldSend = options.send ?? true;

  const store = new ApplicationStore(resolveFromRoot(config.paths.applicationsDb));
  await store.load();

  const allRecords = await store.getAll();

  // Collect emails already sent to avoid duplicates
  const alreadySentEmails = new Set<string>();
  for (const r of allRecords) {
    if (r.notes?.includes('email sent to:')) {
      const match = r.notes.match(/email sent to: ([^\s]+)/);
      if (match) alreadySentEmails.add(match[1].toLowerCase());
    }
  }

  const cutoff = options.recent ? Date.now() - 24 * 60 * 60 * 1000 : 0;

  const candidates = allRecords
    .filter(r =>
      r.status !== ApplicationStatus.APPLIED &&
      !r.notes?.includes('email sent') &&
      r.matchScore >= minScore &&
      (!options.recent || new Date(r.scrapedAt).getTime() >= cutoff)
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
          // Skip if we already sent to this email address
          const newEmails = emails.filter(e => !alreadySentEmails.has(e.toLowerCase()));
          if (newEmails.length === 0) {
            logger.debug(`  [SKIP] ${job.company} — already emailed ${emails[0]}`);
            continue;
          }

          emailJobs.push({
            title: job.title,
            company: job.company,
            location: job.location,
            matchScore: job.matchScore,
            matchedSkills: job.matchedSkills,
            url: job.url,
            emails: newEmails,
            salary: job.salary,
            experience: job.experience,
            description: pageText.slice(0, 500),
            jobId: job.id,
          });
          logger.info(`  [EMAIL] ${job.title} at ${job.company} (score: ${job.matchScore}) — ${newEmails.join(', ')}`);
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

  const resumePath = resolveFromRoot(config.resume.basePdfPath);

  // Export JSON
  const jsonPath = resolveFromRoot('data', 'email-apply-jobs.json');
  await writeFile(jsonPath, JSON.stringify(emailJobs, null, 2), 'utf-8');

  // Export readable text with personalized emails
  const textPath = resolveFromRoot('data', 'email-apply-jobs.txt');
  const sections: string[] = [];
  let sentCount = 0;
  let failCount = 0;

  for (let i = 0; i < emailJobs.length; i++) {
    const job = emailJobs[i];
    const { subject, body } = generateEmail(job, config);
    const to = job.emails[0];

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
      `Sent to:   ${to}`,
      `Subject:   ${subject}`,
      ``,
    ].join('\n'));

    // Send email with resume attached
    if (shouldSend) {
      const creds = loadEmailCredentials();
      if (!creds) {
        logger.error('Cannot send emails — Gmail credentials not configured.');
        logger.info('Create .env file with GMAIL_USER and GMAIL_APP_PASSWORD.');
        logger.info('Emails saved to: ' + textPath);
        break;
      }

      logger.info(`  Sending to ${to} — ${job.title} at ${job.company}...`);
      const senderName = `${config.user.firstName} ${config.user.lastName}`;
      const sent = await sendEmail({ to, subject, body, resumePath, senderName });
      if (sent) {
        sentCount++;
        sections[sections.length - 1] += `Status:    SENT\n`;
        alreadySentEmails.add(to.toLowerCase());
        await store.update(job.jobId, {
          status: ApplicationStatus.APPLIED,
          appliedAt: new Date().toISOString(),
          notes: `email sent to: ${to} (${new Date().toISOString()})`,
        });
        await store.save();
      } else {
        failCount++;
        sections[sections.length - 1] += `Status:    FAILED\n`;
      }
      await delay(3000 + Math.random() * 2000);
    }
  }

  const header = [
    `EMAIL APPLICATION LOG`,
    `Generated: ${new Date().toLocaleString()}`,
    `Total: ${emailJobs.length} job(s) with email addresses`,
    `Sent: ${sentCount} | Failed: ${failCount}`,
    `Resume: ${resumePath}`,
    ``,
  ].join('\n');

  await writeFile(textPath, header + '\n' + sections.join('\n'), 'utf-8');
  logger.success(`Log saved: ${textPath}`);

  if (shouldSend && sentCount > 0) {
    logger.success(`${sentCount} email(s) sent with resume attached.`);
  }
  if (failCount > 0) {
    logger.warn(`${failCount} email(s) failed to send.`);
  }
}
