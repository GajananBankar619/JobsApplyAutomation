// ABOUTME: Centralized CSS selectors for all Indeed India page interactions.
// ABOUTME: Single source of truth — update here when Indeed changes its DOM.

export const INDEED_SELECTORS = {
  listing: {
    jobCards: 'div.job_seen_beacon, div.resultContent, li.css-5lfssm, div[class*="cardOutline"]',
    jobTitle: 'h2.jobTitle a, a[data-jk], h2[class*="jobTitle"] a, a.jcs-JobTitle',
    companyName: 'span[data-testid="company-name"], span.companyName, span.css-63koeb',
    location: 'div[data-testid="text-location"], div.companyLocation, div.css-1p0sjhy',
    salary: 'div.salary-snippet-container, div[class*="salary"], span[class*="salary"], div.css-1cvvo1b',
    postedDate: 'span.date, span[class*="date"], span.css-qvloho',
    jobDescription: 'div.job-snippet, div[class*="snippet"], ul[style]',
    jobLink: 'h2.jobTitle a, a[data-jk], a.jcs-JobTitle',
    jobIdAttr: 'data-jk',
    pagination: {
      nextButton: 'a[data-testid="pagination-page-next"], a[aria-label="Next"], nav a:last-child',
    },
  },

  detail: {
    fullDescription: 'div#jobDescriptionText, div.jobsearch-jobDescriptionText, div.jobsearch-JobComponent-description',
    applyButton: 'button#indeedApplyButton, button[id*="indeedApply"], button.css-1234, div.jobsearch-IndeedApplyButton button',
    companySiteButton: 'a[data-testid="apply-button-link"], a.css-1234[href*="clk"], button[aria-label*="company site"]',
    alreadyApplied: 'div[class*="applied"], span:has-text("Applied")',
  },

  login: {
    loggedInIndicator: 'div[data-gnav-element-name="AccountMenu"], a[href*="account"], span[class*="gnav-Account"]',
  },
} as const;
