// ABOUTME: Track command handlers for listing, stats, updating, and exporting applications.
// ABOUTME: Provides a dashboard view of the job application pipeline.

import { loadConfig } from '../config/configLoader.js';
import { logger } from '../utils/logger.js';
import { ApplicationStore } from '../tracker/store.js';
import { ApplicationStatus, type ApplicationRecord } from '../tracker/types.js';
import { getStats, filterApplications } from '../tracker/queries.js';
import { resolveFromRoot } from '../utils/fileHelpers.js';
import Table from 'cli-table3';
import chalk from 'chalk';
import { writeFile } from 'node:fs/promises';

export async function trackList(filters: {
  status?: string;
  minScore?: number;
  source?: string;
}): Promise<void> {
  const config = await loadConfig();
  const store = new ApplicationStore(resolveFromRoot(config.paths.applicationsDb));
  await store.load();

  const all = await store.getAll();
  const filtered = filterApplications(all, {
    status: filters.status as ApplicationStatus | undefined,
    minScore: filters.minScore,
    source: filters.source,
  });

  if (filtered.length === 0) {
    logger.info('No applications match the given filters.');
    return;
  }

  const table = new Table({
    head: [
      chalk.bold('Score'),
      chalk.bold('Title'),
      chalk.bold('Company'),
      chalk.bold('Location'),
      chalk.bold('Status'),
      chalk.bold('Applied'),
    ],
    colWidths: [7, 30, 20, 15, 10, 12],
    wordWrap: true,
  });

  const statusColors: Record<string, (s: string) => string> = {
    [ApplicationStatus.APPLIED]: chalk.green,
    [ApplicationStatus.MATCHED]: chalk.yellow,
    [ApplicationStatus.SCRAPED]: chalk.gray,
    [ApplicationStatus.FAILED]: chalk.red,
    [ApplicationStatus.SKIPPED]: chalk.gray,
    [ApplicationStatus.INTERVIEW]: chalk.cyan,
    [ApplicationStatus.OFFERED]: chalk.magenta,
    [ApplicationStatus.REJECTED]: chalk.red,
  };

  for (const r of filtered) {
    const colorFn = statusColors[r.status] ?? chalk.white;
    table.push([
      r.matchScore > 0 ? String(r.matchScore) : '-',
      r.title,
      r.company,
      r.location,
      colorFn(r.status),
      r.appliedAt ? new Date(r.appliedAt).toLocaleDateString() : '-',
    ]);
  }

  console.log(table.toString());
  logger.info(`Showing ${filtered.length} of ${all.length} total applications.`);
}

export async function trackStats(): Promise<void> {
  const config = await loadConfig();
  const store = new ApplicationStore(resolveFromRoot(config.paths.applicationsDb));
  await store.load();

  const all = await store.getAll();
  if (all.length === 0) {
    logger.info('No applications tracked yet. Run "scrape naukri" to get started.');
    return;
  }

  const stats = getStats(all);

  console.log('');
  console.log(chalk.bold('  Application Pipeline'));
  console.log(chalk.gray('  --------------------'));

  const statusOrder = [
    ApplicationStatus.SCRAPED,
    ApplicationStatus.MATCHED,
    ApplicationStatus.APPLIED,
    ApplicationStatus.INTERVIEW,
    ApplicationStatus.OFFERED,
    ApplicationStatus.REJECTED,
    ApplicationStatus.SKIPPED,
    ApplicationStatus.FAILED,
  ];

  for (const status of statusOrder) {
    const count = stats.byStatus[status] ?? 0;
    if (count > 0) {
      const bar = '|'.repeat(Math.min(count, 40));
      console.log(`  ${status.padEnd(12)} ${chalk.cyan(bar)} ${count}`);
    }
  }

  console.log('');
  console.log(`  ${chalk.bold('Total:')} ${stats.total}`);
  console.log(`  ${chalk.bold('Avg Match Score:')} ${stats.avgMatchScore}`);
  console.log(`  ${chalk.bold('Applied Today:')} ${stats.appliedToday}`);
  console.log(`  ${chalk.bold('Applied This Week:')} ${stats.appliedThisWeek}`);

  if (stats.topCompanies.length > 0) {
    console.log('');
    console.log(chalk.bold('  Top Companies:'));
    for (const c of stats.topCompanies.slice(0, 5)) {
      console.log(`    ${c.company} (${c.count})`);
    }
  }
  console.log('');
}

export async function trackUpdate(
  id: string,
  updates: { status?: string; notes?: string },
): Promise<void> {
  const config = await loadConfig();
  const store = new ApplicationStore(resolveFromRoot(config.paths.applicationsDb));
  await store.load();

  const all = await store.getAll();
  const record = all.find(r => r.id === id || r.id.startsWith(id));

  if (!record) {
    logger.error(`No application found with ID starting with "${id}".`);
    return;
  }

  const updatePayload: Partial<ApplicationRecord> = {};
  if (updates.status) {
    updatePayload.status = updates.status as ApplicationStatus;
  }
  if (updates.notes) {
    updatePayload.notes = updates.notes;
  }

  await store.update(record.id, updatePayload);
  await store.save();

  logger.success(`Updated ${record.title} at ${record.company} (${record.id.slice(0, 8)})`);
}

export async function trackExport(outputPath: string): Promise<void> {
  const config = await loadConfig();
  const store = new ApplicationStore(resolveFromRoot(config.paths.applicationsDb));
  await store.load();

  const all = await store.getAll();
  if (all.length === 0) {
    logger.info('No applications to export.');
    return;
  }

  const headers = ['ID', 'Title', 'Company', 'Location', 'Score', 'Status', 'Source', 'URL', 'Applied At', 'Matched Skills'];
  const rows = all.map(r => [
    r.id.slice(0, 8),
    `"${r.title.replace(/"/g, '""')}"`,
    `"${r.company.replace(/"/g, '""')}"`,
    `"${r.location.replace(/"/g, '""')}"`,
    String(r.matchScore),
    r.status,
    r.source,
    r.url,
    r.appliedAt ?? '',
    `"${r.matchedSkills.join(', ')}"`,
  ]);

  const csv = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
  await writeFile(outputPath, csv, 'utf-8');

  logger.success(`Exported ${all.length} applications to ${outputPath}`);
}
