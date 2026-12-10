// ABOUTME: Type definitions for the naukri-apply CLI tool configuration.
// ABOUTME: Covers user profile, scraping, matching, apply, questionnaire, resume, and path settings.

export interface UserConfig {
  name: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  linkedinUrl: string;
  city: string;
  experienceYears: number;
  primarySkills: string[];
  secondarySkills: string[];
  preferredLocations: string[];
  preferredRoles: string[];
}

export interface ScrapingConfig {
  maxPagesPerSearch: number;
  delayBetweenPagesMs: number;
  delayJitterMs: number;
  headless: boolean;
}

export interface MatchingWeights {
  requiredSkillMatch: number;
  niceToHaveMatch: number;
  missingSkillPenalty: number;
  experienceMatch: number;
  primaryToolBonus: number;
}

export interface MatchingConfig {
  minScoreToApply: number;
  minScoreToShow: number;
  weights: MatchingWeights;
}

export interface ApplyConfig {
  maxApplicationsPerSession: number;
  delayBetweenApplicationsMs: number;
  delayJitterMs: number;
  dryRunDefault: boolean;
  skipExternalRedirects: boolean;
  uploadTailoredResume: boolean;
  useDirectApi: boolean;
}

export interface QuestionnaireConfig {
  patterns: Record<string, string>;
}

export interface ResumeConfig {
  basePdfPath: string;
  htmlTemplatePath: string;
  dataPath: string;
  outputDir: string;
}

export interface PathsConfig {
  sessionsDir: string;
  applicationsDb: string;
}

export interface AppConfig {
  user: UserConfig;
  scraping: ScrapingConfig;
  matching: MatchingConfig;
  apply: ApplyConfig;
  questionnaire: QuestionnaireConfig;
  resume: ResumeConfig;
  paths: PathsConfig;
}
