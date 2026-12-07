// ABOUTME: Renders a tailored resume HTML from structured data using Handlebars.
// ABOUTME: Combines the resume template with reordered bullets and highlighted skills.

import { readFile } from 'node:fs/promises';
import Handlebars from 'handlebars';
import type { ResumeData } from './resumeData.js';
import type { RankedBullet } from './bulletRanker.js';

interface RankedExperienceEntry {
  company: string;
  location: string;
  title: string;
  dateRange: string;
  rankedBullets: RankedBullet[];
}

interface RankedProjectEntry {
  name: string;
  dateRange: string;
  rankedBullets: RankedBullet[];
}

export interface RenderInput {
  header: ResumeData['header'];
  summary: string;
  skills: ResumeData['skills'];
  certifications: string[];
  experience: RankedExperienceEntry[];
  projects: RankedProjectEntry[];
  education: ResumeData['education'];
}

export class TemplateEngine {
  private compiled: Handlebars.TemplateDelegate | null = null;

  constructor(private templatePath: string) {}

  async render(input: RenderInput): Promise<string> {
    if (!this.compiled) {
      const templateSource = await readFile(this.templatePath, 'utf-8');
      this.compiled = Handlebars.compile(templateSource);
    }

    return this.compiled(input);
  }
}
