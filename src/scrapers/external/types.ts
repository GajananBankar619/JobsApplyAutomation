// ABOUTME: Shared types for external ATS career site form filling.
// ABOUTME: Defines applicant data shape and handler contract for each ATS platform.

import type { Page } from 'playwright';

export type ATSPlatform =
  | 'workday'
  | 'greenhouse'
  | 'lever'
  | 'icims'
  | 'taleo'
  | 'smartrecruiters'
  | 'unknown';

export interface ApplicantData {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  linkedinUrl: string;
  city: string;
  currentCTC: string;
  expectedCTC: string;
  noticePeriod: string;
  experience: string;
  summary: string;
}

export interface ATSHandler {
  fillApplication(
    page: Page,
    data: ApplicantData,
    resumePath: string,
  ): Promise<ATSFillResult>;
}

export interface ATSFillResult {
  success: boolean;
  platform: ATSPlatform | 'unknown';
  error?: string;
  screenshotTaken?: boolean;
}
