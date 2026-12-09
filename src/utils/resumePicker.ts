// ABOUTME: Selects the best resume variant based on job title and matched skills.
// ABOUTME: Maps Selenium/Java jobs and API jobs to their specialized resumes.

import { resolveFromRoot } from './fileHelpers.js';

const RESUME_VARIANTS = [
  {
    keywords: ['selenium', 'webdriver', 'testng', 'maven'],
    titleKeywords: ['selenium', 'java'],
    excludeTitle: ['javascript'],
    path: 'data/resumes/Gajanan_Bankar_Resume_Selenium_Java.pdf',
    label: 'Selenium+Java',
  },
  {
    keywords: ['rest-assured', 'postman', 'api testing', 'api automation'],
    titleKeywords: ['api', 'rest assured', 'postman', 'backend test'],
    excludeTitle: [],
    path: 'data/resumes/Gajanan_Bankar_Resume_API_Automation.pdf',
    label: 'API Automation',
  },
];

const DEFAULT_RESUME = 'Gajanan_Bankar_Resume.pdf';

export function pickResumeForJob(
  title: string,
  matchedSkills: string[],
): { path: string; label: string } {
  const titleLower = title.toLowerCase();
  const skillsLower = matchedSkills.map(s => s.toLowerCase());

  for (const variant of RESUME_VARIANTS) {
    const excluded = variant.excludeTitle.some(ex => titleLower.includes(ex));
    if (excluded) continue;

    const titleMatch = variant.titleKeywords.some(kw => titleLower.includes(kw));
    if (titleMatch) {
      return { path: resolveFromRoot(variant.path), label: variant.label };
    }

    const skillMatch = variant.keywords.some(kw => skillsLower.includes(kw));
    if (skillMatch) {
      return { path: resolveFromRoot(variant.path), label: variant.label };
    }
  }

  return { path: resolveFromRoot(DEFAULT_RESUME), label: 'Playwright/TypeScript' };
}
