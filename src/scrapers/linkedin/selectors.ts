// ABOUTME: Centralized CSS selectors for all LinkedIn page interactions.
// ABOUTME: Single source of truth — update here when LinkedIn changes its DOM.

export const LINKEDIN_SELECTORS = {
  listing: {
    jobCards: 'div.base-card, div.job-search-card, li.jobs-search-results__list-item',
    jobTitle: 'h3.base-search-card__title, a.base-card__full-link',
    companyName: 'h4.base-search-card__subtitle, a.hidden-nested-link',
    location: 'span.job-search-card__location',
    postedDate: 'time, span.job-search-card__listdate',
    jobLink: 'a.base-card__full-link',
    pagination: {
      nextButton: 'button[aria-label="Next"], a.artdeco-pagination__button--next',
    },
  },

  detail: {
    fullDescription: 'div.description__text, div.show-more-less-html__markup, div.jobs-description__content',
    easyApplyButton: 'button.jobs-apply-button, button[aria-label*="Easy Apply"]',
    externalApplyLink: 'a.jobs-apply-button--external, a[data-tracking-control-name*="apply"]',
    appliedBadge: 'span.artdeco-inline-feedback, span.jobs-apply-badge, li-icon[type="success-pebble-icon"]',
  },

  easyApply: {
    modal: 'div.jobs-easy-apply-modal, div[class*="easy-apply-modal"]',
    nextButton: 'button[aria-label="Continue to next step"], footer button.artdeco-button--primary',
    reviewButton: 'button[aria-label="Review your application"]',
    submitButton: 'button[aria-label="Submit application"]',
    uploadInput: 'input[type="file"]',
    textInput: 'input[type="text"]:not([readonly]), textarea:not([readonly])',
    selectInput: 'select',
    errorMessage: 'div.artdeco-inline-feedback--error',
    closeButton: 'button[aria-label="Dismiss"], button[data-test-modal-close-btn]',
    discardButton: 'button[data-test-dialog-primary-btn]',
  },

  login: {
    loggedInIndicator: 'img.global-nav__me-photo, div.feed-identity-module, button[class*="nav-item__profile"]',
  },
} as const;
