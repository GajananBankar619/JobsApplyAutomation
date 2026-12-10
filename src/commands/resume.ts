// ABOUTME: CLI command handler for tailoring resumes to specific job descriptions.
// ABOUTME: Reorders bullets by relevance, highlights matched skills, and generates PDFs.

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { loadConfig } from '../config/configLoader.js';
import { ApplicationStore } from '../tracker/store.js';
import { ApplicationStatus } from '../tracker/types.js';
import { KeywordExtractor } from '../matcher/keywordExtractor.js';
import { SKILL_TAXONOMY } from '../matcher/skillTaxonomy.js';
import { BulletRanker } from '../resume/bulletRanker.js';
import { TemplateEngine, type RenderInput } from '../resume/templateEngine.js';
import { PdfGenerator } from '../resume/pdfGenerator.js';
import type { ResumeData } from '../resume/resumeData.js';
import { logger } from '../utils/logger.js';
import { resolveFromRoot } from '../utils/fileHelpers.js';

export interface ResumeTailorOptions {
  jobId?: string;
  allMatched?: boolean;
  preview?: boolean;
}

export async function tailorResume(options: ResumeTailorOptions): Promise<void> {
  const config = await loadConfig();
  const store = new ApplicationStore(resolveFromRoot(config.paths.applicationsDb));
  await store.load();

  let jobs;
  if (options.jobId) {
    const job = await store.findByJobId(options.jobId);
    if (!job) {
      logger.error(`Job not found: ${options.jobId}`);
      return;
    }
    jobs = [job];
  } else if (options.allMatched) {
    jobs = await store.findByStatus(ApplicationStatus.MATCHED);
    if (jobs.length === 0) {
      logger.warn('No matched jobs found. Run "match" first.');
      return;
    }
  } else {
    logger.error('Provide --job-id or --all-matched');
    return;
  }

  const dataPath = resolveFromRoot(config.resume.dataPath);
  const raw = await readFile(dataPath, 'utf-8');
  const resumeData: ResumeData = JSON.parse(raw);

  if (!resumeData.header.phone) resumeData.header.phone = '+91-' + config.user.phone;
  if (!resumeData.header.email) resumeData.header.email = config.user.email;
  if (!resumeData.header.linkedin) resumeData.header.linkedin = config.user.linkedinUrl.replace(/^https?:\/\//, '');

  const templatePath = resolveFromRoot(config.resume.htmlTemplatePath);
  const templateEngine = new TemplateEngine(templatePath);
  const pdfGenerator = new PdfGenerator();
  const extractor = new KeywordExtractor(SKILL_TAXONOMY);
  const ranker = new BulletRanker();

  const outputDir = resolveFromRoot(config.resume.outputDir);
  let generated = 0;

  for (const job of jobs) {
    logger.info(`Tailoring for: ${job.title} at ${job.company}`);

    const keywords = extractor.extract(job.description);

    const rankedExperience = resumeData.experience.map((exp) => ({
      company: exp.company,
      location: exp.location,
      title: exp.title,
      dateRange: exp.dateRange,
      rankedBullets: ranker.rankBullets(exp.bullets, keywords),
    }));

    const rankedProjects = resumeData.projects.map((proj) => ({
      name: proj.name,
      dateRange: proj.dateRange,
      rankedBullets: ranker.rankBullets(proj.bullets, keywords),
    }));

    if (options.preview) {
      logPreview(rankedExperience, rankedProjects, keywords.map((k) => k.skill));
      continue;
    }

    const renderInput: RenderInput = {
      header: resumeData.header,
      summary: resumeData.summary,
      skills: resumeData.skills,
      certifications: resumeData.certifications,
      experience: rankedExperience,
      projects: rankedProjects,
      education: resumeData.education,
    };

    const html = await templateEngine.render(renderInput);
    const safeName = resumeData.header.name.replace(/\s+/g, '_');
    const pdfPath = path.join(outputDir, `${job.jobId}_${safeName}.pdf`);
    await pdfGenerator.generatePdf(html, pdfPath);
    generated++;
  }

  if (!options.preview) {
    logger.success(`Generated ${generated} tailored resume(s) in ${outputDir}`);
  }
}

function logPreview(
  experience: { company: string; rankedBullets: { text: string; relevanceScore: number }[] }[],
  projects: { name: string; rankedBullets: { text: string; relevanceScore: number }[] }[],
  matchedSkills: string[],
): void {
  logger.info(`Matched skills: ${matchedSkills.join(', ')}`);
  logger.info('');

  for (const exp of experience) {
    logger.info(`  ${exp.company}:`);
    for (const b of exp.rankedBullets) {
      const marker = b.relevanceScore > 0 ? `[${b.relevanceScore}]` : '[ ]';
      logger.info(`    ${marker} ${b.text.substring(0, 90)}...`);
    }
  }

  for (const proj of projects) {
    logger.info(`  ${proj.name}:`);
    for (const b of proj.rankedBullets) {
      const marker = b.relevanceScore > 0 ? `[${b.relevanceScore}]` : '[ ]';
      logger.info(`    ${marker} ${b.text.substring(0, 90)}...`);
    }
  }
}
