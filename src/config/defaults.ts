// ABOUTME: Default configuration values for the naukri-apply CLI tool.
// ABOUTME: Pre-filled with Gajanan Bankar's profile, skills, and sensible automation defaults.

import type { AppConfig } from "./types.js";
import { env } from "../utils/envLoader.js";

export const DEFAULT_CONFIG: AppConfig = {
  user: {
    name: "Gajanan Bankar",
    firstName: env("USER_FIRST_NAME") || "Gajanan",
    lastName: env("USER_LAST_NAME") || "Bankar",
    email: env("USER_EMAIL"),
    phone: env("USER_PHONE"),
    linkedinUrl: env("USER_LINKEDIN_URL"),
    city: env("USER_CITY") || "Nagpur",
    experienceYears: 6,
    primarySkills: [
      "playwright",
      "typescript",
      "selenium",
      "test-automation",
      "javascript",
      "java",
      "rest-assured",
      "postman",
    ],
    secondarySkills: [
      "jenkins",
      "testng",
      "bdd-cucumber",
      "pom",
      "git",
      "jira",
      "azure-devops",
      "maven",
    ],
    preferredLocations: [
      "Pune",
      "Nagpur",
      "Bangalore",
      "Mumbai",
      "Hyderabad",
      "Remote",
    ],
    preferredRoles: [
      "Test Automation Engineer",
      "SDET",
      "QA Automation Engineer",
      "Senior QA Engineer",
    ],
  },

  scraping: {
    maxPagesPerSearch: 5,
    delayBetweenPagesMs: 2000,
    delayJitterMs: 1000,
    headless: true,
  },

  matching: {
    minScoreToApply: 50,
    minScoreToShow: 30,
    weights: {
      requiredSkillMatch: 10,
      niceToHaveMatch: 3,
      missingSkillPenalty: 5,
      experienceMatch: 15,
      primaryToolBonus: 20,
    },
  },

  apply: {
    maxApplicationsPerSession: 20,
    delayBetweenApplicationsMs: 5000,
    delayJitterMs: 3000,
    dryRunDefault: true,
    skipExternalRedirects: true,
    uploadTailoredResume: true,
    useDirectApi: true,
  },

  questionnaire: {
    patterns: {
      ".*current.*ctc.*|.*current.*salary.*": "11 LPA",
      ".*expected.*ctc.*|.*expected.*salary.*": "17 LPA",
      ".*notice.*period.*": "30 days",
      ".*experience.*playwright.*": "4 years",
      ".*experience.*selenium.*": "5 years",
      ".*experience.*automation.*|.*experience.*testing.*": "6 years",
      ".*total.*experience.*|.*overall.*experience.*": "6 years",
      ".*relocate.*": "Yes",
      ".*work.*from.*|.*remote.*|.*wfh.*|.*hybrid.*": "Hybrid",
    },
  },

  resume: {
    basePdfPath: "Gajanan_Bankar_Resume.pdf",
    htmlTemplatePath: "templates/resume-base.html",
    dataPath: "templates/resume-data.json",
    outputDir: "data/resumes",
  },

  paths: {
    sessionsDir: "data/sessions",
    applicationsDb: "data/applications.json",
  },
};
