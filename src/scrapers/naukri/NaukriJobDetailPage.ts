// ABOUTME: Playwright page object for extracting full job details from a Naukri job page.
// ABOUTME: Navigates to a job URL, parses the description, skills, and metadata.

import type { Page } from 'playwright';
import { NAUKRI_SELECTORS } from './selectors.js';
import { retryAction } from '../../browser/retryHelper.js';
import { logger } from '../../utils/logger.js';

export interface JobDetail {
  title: string;
  company: string;
  location: string;
  experience: string;
  salary: string;
  fullDescription: string;
  requiredSkills: string[];
  roleCategory: string;
  industryType: string;
  employmentType: string;
  postedDate: string;
  url: string;
  naukriJobId: string;
}

export class NaukriJobDetailPage {
  constructor(private page: Page) {}

  async navigate(url: string): Promise<void> {
    await this.page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await this.page.waitForTimeout(1500);
  }

  async extractDetail(): Promise<JobDetail> {
    const sel = NAUKRI_SELECTORS.detail;
    const url = this.page.url();
    const naukriJobId = this.extractJobId(url);

    const title = await this.safeText('h1, div.jd-header-title, span.title');
    const company = await this.safeText(`${sel.companyInfo} a, a.comp-name, div.jd-header-comp-name a`);
    const location = await this.safeText('span.locWdth, span.loc, div.location span, span[class*="location"]');
    const experience = await this.safeText('span.expwdth, span.exp, div.experience span, span[class*="experience"]');
    const salary = await this.safeText('span.sal, span.salary, div.salary span, span[class*="salary"]');
    const postedDate = await this.safeText('span.job-post-day, span.date, div.posted-date');

    const fullDescription = await retryAction(
      async () => {
        const el = await this.page.$(sel.fullDescription);
        if (!el) return '';
        return (await el.textContent()) ?? '';
      },
      { maxRetries: 2, backoffMs: 500 },
    );

    const requiredSkills = await this.extractSkills(sel.keySkills);

    const roleCategory = await this.safeText('div.role-details span:nth-child(2), div.other-details span.details');
    const industryType = await this.safeText('div.industry-type span, div.other-details:nth-of-type(2) span.details');
    const employmentType = await this.safeText('div.employment-type span, div.other-details:nth-of-type(3) span.details');

    logger.debug(`Extracted detail for job ${naukriJobId}: "${title}" at "${company}"`);

    return {
      title: title.trim(),
      company: company.trim(),
      location: location.trim(),
      experience: experience.trim(),
      salary: salary.trim(),
      fullDescription: fullDescription.trim(),
      requiredSkills,
      roleCategory: roleCategory.trim(),
      industryType: industryType.trim(),
      employmentType: employmentType.trim(),
      postedDate: postedDate.trim(),
      url,
      naukriJobId,
    };
  }

  async isAlreadyApplied(): Promise<boolean> {
    try {
      const el = await this.page.$(NAUKRI_SELECTORS.apply.alreadyApplied);
      return el !== null;
    } catch {
      return false;
    }
  }

  private async safeText(selector: string): Promise<string> {
    try {
      const el = await this.page.$(selector);
      if (!el) return '';
      return (await el.textContent()) ?? '';
    } catch {
      return '';
    }
  }

  private async extractSkills(selector: string): Promise<string[]> {
    try {
      const elements = await this.page.$$(selector);
      const skills: string[] = [];
      for (const el of elements) {
        const text = await el.textContent();
        if (text?.trim()) {
          skills.push(text.trim());
        }
      }
      return skills;
    } catch {
      return [];
    }
  }

  private extractJobId(url: string): string {
    const match = url.match(/\/(\d+)\??/);
    if (match) return match[1];
    const jdMatch = url.match(/jd=(\w+)/);
    if (jdMatch) return jdMatch[1];
    return url.split('/').pop()?.split('?')[0] ?? 'unknown';
  }
}
