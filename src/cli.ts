// ABOUTME: CLI entry point for the naukri-apply job search and auto-apply tool.
// ABOUTME: Defines all commands using Commander.js and delegates to command handlers.

import { Command } from 'commander';
import { logger } from './utils/logger.js';
import { scrapeNaukri, scrapeIndeed, scrapeLinkedIn } from './commands/scrape.js';
import { linkedinApply } from './commands/linkedin-apply.js';
import { matchJobs } from './commands/match.js';
import { trackList, trackStats, trackUpdate, trackExport } from './commands/track.js';
import { authLogin, authStatus } from './commands/auth.js';
import { applyToJobs } from './commands/apply.js';
import { manualApply } from './commands/manual-apply.js';
import { emailApply } from './commands/email-apply.js';
import { runDaily } from './commands/daily.js';
import { tailorResume } from './commands/resume.js';

const program = new Command();

program
  .name('naukri-apply')
  .description('Job search assistant with Naukri auto-apply')
  .version('1.0.0');

const auth = program.command('auth').description('Manage login sessions');

auth
  .command('login')
  .description('Open browser for manual login and save session')
  .option('--site <site>', 'Site to login to: naukri or linkedin (default: naukri)')
  .action(async (opts) => {
    try {
      await authLogin(opts.site ?? 'naukri');
    } catch (err) {
      logger.error(`Auth login failed: ${err instanceof Error ? err.message : err}`);
      process.exit(1);
    }
  });

auth
  .command('status')
  .description('Check if saved session exists')
  .option('--site <site>', 'Site to check: naukri or linkedin (default: naukri)')
  .action(async (opts) => {
    try {
      await authStatus(opts.site ?? 'naukri');
    } catch (err) {
      logger.error(`Auth status check failed: ${err instanceof Error ? err.message : err}`);
      process.exit(1);
    }
  });

const scrape = program.command('scrape').description('Scrape job listings from job portals');

scrape
  .command('naukri')
  .description('Scrape Naukri job listings')
  .requiredOption('-k, --keywords <keywords>', 'Search keywords (e.g., "playwright SDET")')
  .option('-l, --location <location>', 'Location filter (e.g., "Pune")')
  .option('--exp-min <n>', 'Minimum experience years', parseInt)
  .option('--exp-max <n>', 'Maximum experience years', parseInt)
  .option('--pages <n>', 'Maximum pages to scrape', parseInt)
  .option('--recent', 'Only jobs posted in the last 24 hours')
  .action(async (opts) => {
    try {
      await scrapeNaukri({
        keywords: opts.keywords,
        location: opts.location,
        expMin: opts.expMin,
        expMax: opts.expMax,
        pages: opts.pages,
        recent: opts.recent,
      });
    } catch (err) {
      logger.error(`Scrape failed: ${err instanceof Error ? err.message : err}`);
      process.exit(1);
    }
  });

scrape
  .command('indeed')
  .description('Scrape Indeed India job listings')
  .requiredOption('-k, --keywords <keywords>', 'Search keywords')
  .option('-l, --location <location>', 'Location filter')
  .option('--pages <n>', 'Maximum pages to scrape', parseInt)
  .option('--recent', 'Only jobs posted in the last 24 hours')
  .action(async (opts) => {
    try {
      await scrapeIndeed({
        keywords: opts.keywords,
        location: opts.location,
        pages: opts.pages,
        recent: opts.recent,
      });
    } catch (err) {
      logger.error(`Indeed scrape failed: ${err instanceof Error ? err.message : err}`);
      process.exit(1);
    }
  });

scrape
  .command('linkedin')
  .description('Scrape LinkedIn job listings')
  .requiredOption('-k, --keywords <keywords>', 'Search keywords')
  .option('-l, --location <location>', 'Location filter (default: India)')
  .option('--pages <n>', 'Maximum pages to scrape', parseInt)
  .option('--recent', 'Only jobs posted in the last 24 hours')
  .action(async (opts) => {
    try {
      await scrapeLinkedIn({
        keywords: opts.keywords,
        location: opts.location,
        pages: opts.pages,
        recent: opts.recent,
      });
    } catch (err) {
      logger.error(`LinkedIn scrape failed: ${err instanceof Error ? err.message : err}`);
      process.exit(1);
    }
  });

program
  .command('linkedin-apply')
  .description('Apply to LinkedIn jobs — auto-apply where possible, report rest')
  .option('--min-score <n>', 'Minimum match score (default: 50)', parseInt)
  .option('--max <n>', 'Maximum jobs to process', parseInt)
  .option('--dry-run', 'Preview without applying')
  .action(async (opts) => {
    try {
      await linkedinApply({
        minScore: opts.minScore,
        max: opts.max,
        dryRun: opts.dryRun,
      });
    } catch (err) {
      logger.error(`LinkedIn apply failed: ${err instanceof Error ? err.message : err}`);
      process.exit(1);
    }
  });

program
  .command('match')
  .description('Score scraped jobs against your skill profile')
  .option('--min-score <n>', 'Minimum score to display', parseInt)
  .option('--dry-run', 'Show scores without updating statuses')
  .action(async (opts) => {
    try {
      await matchJobs({
        minScore: opts.minScore,
        dryRun: opts.dryRun,
      });
    } catch (err) {
      logger.error(`Match failed: ${err instanceof Error ? err.message : err}`);
      process.exit(1);
    }
  });

program
  .command('apply')
  .description('Auto-apply to matched Naukri jobs')
  .option('--dry-run', 'Preview applications without submitting')
  .option('--live', 'Actually submit applications (overrides dry-run default)')
  .option('--max <n>', 'Maximum applications per session', parseInt)
  .option('--job-id <id>', 'Apply to a specific job by its Naukri ID')
  .option('--min-score <n>', 'Minimum match score to apply', parseInt)
  .option('--tailor-resume', 'Generate tailored resume per job')
  .action(async (opts) => {
    try {
      await applyToJobs({
        dryRun: opts.live ? false : opts.dryRun,
        max: opts.max,
        jobId: opts.jobId,
        minScore: opts.minScore,
        tailorResume: opts.tailorResume,
      });
    } catch (err) {
      logger.error(`Apply failed: ${err instanceof Error ? err.message : err}`);
      process.exit(1);
    }
  });

program
  .command('manual-apply')
  .description('Open external-redirect jobs (company site apply) in browser for manual application')
  .option('--min-score <n>', 'Minimum match score (default: 70)', parseInt)
  .option('--max <n>', 'Maximum jobs to process', parseInt)
  .option('--no-open', 'Export only, do not open in browser')
  .option('--no-export', 'Open in browser only, do not export to file')
  .action(async (opts) => {
    try {
      await manualApply({
        minScore: opts.minScore,
        max: opts.max,
        open: opts.open,
        export: opts.export,
      });
    } catch (err) {
      logger.error(`Manual apply failed: ${err instanceof Error ? err.message : err}`);
      process.exit(1);
    }
  });

program
  .command('email-apply')
  .description('Find jobs with email addresses — sends personalized emails with resume attached')
  .option('--min-score <n>', 'Minimum match score (default: 70)', parseInt)
  .option('--max <n>', 'Maximum jobs to scan', parseInt)
  .option('--no-send', 'Export emails to file only, do not send via SMTP')
  .action(async (opts) => {
    try {
      await emailApply({
        minScore: opts.minScore,
        max: opts.max,
        send: opts.send,
      });
    } catch (err) {
      logger.error(`Email apply failed: ${err instanceof Error ? err.message : err}`);
      process.exit(1);
    }
  });

program
  .command('daily')
  .description('Run full daily pipeline: scrape -> match -> auto-apply -> manual-apply -> email-apply')
  .option('-k, --keywords <keywords...>', 'Custom search keywords (default: playwright, SDET, QA automation)')
  .option('-l, --locations <locations...>', 'Location filters')
  .option('--min-score <n>', 'Minimum match score (default: 50)', parseInt)
  .option('--max-apply <n>', 'Max auto-apply per run (default: 15)', parseInt)
  .option('--skip-manual', 'Skip company-site manual apply step')
  .option('--skip-email', 'Skip email apply step')
  .option('--dry-run', 'Preview everything without submitting or opening')
  .action(async (opts) => {
    try {
      await runDaily({
        keywords: opts.keywords,
        locations: opts.locations,
        minScore: opts.minScore,
        maxApply: opts.maxApply,
        skipManual: opts.skipManual,
        skipEmail: opts.skipEmail,
        dryRun: opts.dryRun,
      });
    } catch (err) {
      logger.error(`Daily pipeline failed: ${err instanceof Error ? err.message : err}`);
      process.exit(1);
    }
  });

program
  .command('resume')
  .description('Generate a tailored resume for a specific job')
  .option('--job-id <id>', 'Tailor for a specific job by its ID')
  .option('--all-matched', 'Tailor for all matched jobs')
  .option('--preview', 'Preview bullet reordering without generating PDF')
  .action(async (opts) => {
    try {
      await tailorResume({
        jobId: opts.jobId,
        allMatched: opts.allMatched,
        preview: opts.preview,
      });
    } catch (err) {
      logger.error(`Resume tailoring failed: ${err instanceof Error ? err.message : err}`);
      process.exit(1);
    }
  });

const track = program.command('track').description('Manage application tracking');

track
  .command('list')
  .description('List tracked applications')
  .option('--status <status>', 'Filter by status (scraped, matched, applied, etc.)')
  .option('--min-score <n>', 'Filter by minimum match score', parseInt)
  .option('--source <source>', 'Filter by source (naukri, linkedin)')
  .action(async (opts) => {
    try {
      await trackList({
        status: opts.status,
        minScore: opts.minScore,
        source: opts.source,
      });
    } catch (err) {
      logger.error(`Track list failed: ${err instanceof Error ? err.message : err}`);
      process.exit(1);
    }
  });

track
  .command('stats')
  .description('Show application statistics')
  .action(async () => {
    try {
      await trackStats();
    } catch (err) {
      logger.error(`Track stats failed: ${err instanceof Error ? err.message : err}`);
      process.exit(1);
    }
  });

track
  .command('update <id>')
  .description('Update an application status or notes')
  .option('--status <status>', 'New status (interview, rejected, offered)')
  .option('--notes <notes>', 'Add notes to the application')
  .action(async (id: string, opts) => {
    try {
      await trackUpdate(id, {
        status: opts.status,
        notes: opts.notes,
      });
    } catch (err) {
      logger.error(`Track update failed: ${err instanceof Error ? err.message : err}`);
      process.exit(1);
    }
  });

track
  .command('export')
  .description('Export applications to CSV')
  .option('-o, --output <path>', 'Output file path', 'applications.csv')
  .action(async (opts) => {
    try {
      await trackExport(opts.output);
    } catch (err) {
      logger.error(`Track export failed: ${err instanceof Error ? err.message : err}`);
      process.exit(1);
    }
  });

program.parse();
