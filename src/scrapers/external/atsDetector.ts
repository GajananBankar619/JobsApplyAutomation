// ABOUTME: Detects which ATS platform a career page uses from URL patterns and DOM signatures.
// ABOUTME: Returns the platform name so the correct handler can fill the application form.

import type { Page } from 'playwright';
import type { ATSPlatform } from './types.js';
import { logger } from '../../utils/logger.js';

interface ATSSignature {
  platform: ATSPlatform;
  urlPatterns: RegExp[];
  domSelectors: string[];
}

const ATS_SIGNATURES: ATSSignature[] = [
  {
    platform: 'workday',
    urlPatterns: [
      /myworkdayjobs\.com/i,
      /wd\d+\.myworkday\.com/i,
      /workday\.com\/.*\/job/i,
    ],
    domSelectors: [
      '[data-automation-id="jobPostingPage"]',
      '[data-automation-id="jobPostingApplyButton"]',
      '#workday-container',
    ],
  },
  {
    platform: 'greenhouse',
    urlPatterns: [
      /boards\.greenhouse\.io/i,
      /job-boards\.greenhouse\.io/i,
      /greenhouse\.io\/.*\/jobs/i,
    ],
    domSelectors: [
      '#app_body #main',
      'div#application',
      '#application_form',
      'form[action*="greenhouse"]',
    ],
  },
  {
    platform: 'lever',
    urlPatterns: [
      /jobs\.lever\.co/i,
      /lever\.co\/.*\/apply/i,
    ],
    domSelectors: [
      '.application-form',
      '.posting-headline',
      '.lever-application-form',
    ],
  },
  {
    platform: 'icims',
    urlPatterns: [
      /careers-.*\.icims\.com/i,
      /icims\.com/i,
    ],
    domSelectors: [
      'div.iCIMS_MainWrapper',
      '.iCIMS_JobsTable',
    ],
  },
  {
    platform: 'taleo',
    urlPatterns: [
      /taleo\.net/i,
      /oracle\.com\/talentcloud/i,
    ],
    domSelectors: [
      '#requisitionDescriptionInterface',
      '.taleo-container',
    ],
  },
  {
    platform: 'smartrecruiters',
    urlPatterns: [
      /jobs\.smartrecruiters\.com/i,
      /smartrecruiters\.com/i,
    ],
    domSelectors: [
      '.openings-content',
      '#st-apply',
    ],
  },
];

export async function detectATS(page: Page): Promise<ATSPlatform> {
  const url = page.url().toLowerCase();

  // Phase 1: URL pattern matching (fast, no DOM access)
  for (const sig of ATS_SIGNATURES) {
    if (sig.urlPatterns.some(p => p.test(url))) {
      logger.debug(`ATS detected by URL: ${sig.platform} (${url.slice(0, 80)})`);
      return sig.platform;
    }
  }

  // Phase 2: DOM signature matching (slower, requires page interaction)
  for (const sig of ATS_SIGNATURES) {
    for (const selector of sig.domSelectors) {
      const found = await page.locator(selector).first()
        .isVisible({ timeout: 2000 }).catch(() => false);
      if (found) {
        logger.debug(`ATS detected by DOM: ${sig.platform} (selector: ${selector})`);
        return sig.platform;
      }
    }
  }

  logger.debug(`ATS unknown for URL: ${url.slice(0, 100)}`);
  return 'unknown';
}
