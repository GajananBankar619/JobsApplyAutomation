// ABOUTME: Match command handler that scores scraped jobs against user skills.
// ABOUTME: Uses keyword extraction and weighted scoring to rank job relevance.

import { loadConfig } from '../config/configLoader.js';
import { logger } from '../utils/logger.js';
import { ApplicationStore } from '../tracker/store.js';
import { ApplicationStatus } from '../tracker/types.js';
import { KeywordExtractor } from '../matcher/keywordExtractor.js';
import { JobScorer } from '../matcher/jobScorer.js';
import { SKILL_TAXONOMY } from '../matcher/skillTaxonomy.js';
import { loadUserProfile } from '../matcher/userProfile.js';
import { resolveFromRoot } from '../utils/fileHelpers.js';
import Table from 'cli-table3';
import chalk from 'chalk';

interface MatchOptions {
  minScore?: number;
  dryRun?: boolean;
}

export async function matchJobs(options: MatchOptions): Promise<void> {
  const config = await loadConfig();
  const minScoreToShow = options.minScore ?? config.matching.minScoreToShow;
  const minScoreToApply = config.matching.minScoreToApply;
  const dryRun = options.dryRun ?? false;

  const store = new ApplicationStore(resolveFromRoot(config.paths.applicationsDb));
  await store.load();

  const scraped = await store.findByStatus(ApplicationStatus.SCRAPED);
  if (scraped.length === 0) {
    logger.warn('No scraped jobs to match. Run "scrape naukri" first.');
    return;
  }

  logger.info(`Scoring ${scraped.length} scraped jobs against your profile...`);

  const userProfile = loadUserProfile(config);
  const extractor = new KeywordExtractor(SKILL_TAXONOMY);
  const scorer = new JobScorer(userProfile, extractor);

  const table = new Table({
    head: [
      chalk.bold('Score'),
      chalk.bold('Title'),
      chalk.bold('Company'),
      chalk.bold('Location'),
      chalk.bold('Matched'),
      chalk.bold('Missing'),
    ],
    colWidths: [7, 30, 20, 15, 25, 20],
    wordWrap: true,
  });

  let matchedCount = 0;
  let shownCount = 0;

  for (const record of scraped) {
    const textToScore = [record.title, record.description, record.matchedSkills.join(' ')].filter(Boolean).join(' ');
    const result = scorer.score(textToScore);

    if (result.overallScore >= minScoreToShow) {
      const scoreColor = result.overallScore >= 70 ? chalk.green
        : result.overallScore >= 50 ? chalk.yellow
        : chalk.red;

      table.push([
        scoreColor(`${result.overallScore}`),
        record.title,
        record.company,
        record.location,
        result.matchedSkills.slice(0, 5).join(', '),
        result.missingSkills.slice(0, 4).join(', '),
      ]);
      shownCount++;
    }

    if (result.overallScore >= minScoreToApply && !dryRun) {
      await store.update(record.id, {
        status: ApplicationStatus.MATCHED,
        matchScore: result.overallScore,
        matchedSkills: result.matchedSkills,
        missingSkills: result.missingSkills,
      });
      matchedCount++;
    }
  }

  if (shownCount > 0) {
    console.log(table.toString());
  }

  if (dryRun) {
    logger.info(`[DRY RUN] Would match ${shownCount} jobs (score >= ${minScoreToApply}).`);
  } else {
    logger.success(`${matchedCount} jobs matched (score >= ${minScoreToApply}). ${scraped.length - matchedCount} below threshold.`);
  }

  await store.save();
}
