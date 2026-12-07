// ABOUTME: Type definitions for the application tracking system.
// ABOUTME: Defines ApplicationRecord schema and status lifecycle enum.

export enum ApplicationStatus {
  SCRAPED = 'scraped',
  MATCHED = 'matched',
  APPLIED = 'applied',
  SKIPPED = 'skipped',
  FAILED = 'failed',
  INTERVIEW = 'interview',
  REJECTED = 'rejected',
  OFFERED = 'offered',
}

export interface ApplicationRecord {
  id: string;
  jobId: string;
  source: 'naukri' | 'linkedin' | 'indeed';
  url: string;
  title: string;
  company: string;
  location: string;
  salary: string;
  experience: string;
  description: string;
  matchScore: number;
  matchedSkills: string[];
  missingSkills: string[];
  status: ApplicationStatus;
  appliedAt: string | null;
  scrapedAt: string;
  updatedAt: string;
  resumeUsed: string | null;
  notes: string;
  applyFlowType: string | null;
  error: string | null;
}
