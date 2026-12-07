// ABOUTME: Centralized CSS selectors for all Naukri.com page interactions.
// ABOUTME: Single source of truth — update here when Naukri changes its DOM.

export const NAUKRI_SELECTORS = {
  search: {
    keywordInput: 'input.suggestor-input[placeholder*="skill"], input.nI-gNb-sb__main-input, input[placeholder*="Enter keyword"]',
    locationInput: 'input.suggestor-input[placeholder*="location"], input[placeholder*="Enter location"], #locationSugg input',
    experienceDropdown: '#experienceDD, span.nI-gNb-sb__exp, div.experience select',
    experienceOption: (years: number) => `li[data-val="${years}"], option[value="${years}"]`,
    searchButton: 'button.qsbSubmit, button.nI-gNb-sb__icon-wrapper, button[type="submit"]',
  },

  listing: {
    jobCards: 'div.srp-jobtuple-wrapper, article.jobTuple, div.cust-job-tuple, div.list',
    jobTitle: 'a.title, a.title-href, h2 a',
    companyName: 'a.comp-name, span.comp-name, a.subTitle',
    experience: 'span.expwdth, span.exp, span.ni-job-tuple-icon-srp-experience',
    salary: 'span.sal, span.salary, span.ni-job-tuple-icon-srp-rupee',
    location: 'span.locWdth, span.loc, span.ni-job-tuple-icon-srp-location',
    postedDate: 'span.job-post-day, span.date, span.ni-job-tuple-icon-srp-calendar',
    jobDescription: 'span.job-desc, div.job-description, div.job-desc',
    jobLink: 'a.title, a.title-href, h2 a',
    keySkills: 'ul.tags-gt li, span.tag-li, ul.list-tags li',
    pagination: {
      nextButton: 'a.fright.fs14.btn-secondary, a[class*="next"], a.styles_btn-secondary',
      pageLinks: 'div.pagination a, div.srpPagination a',
    },
  },

  detail: {
    fullDescription: 'div.styles_JDC__dang-inner-html__h0K4t, div.job-desc, section.styles_job-desc-container, div.dang-inner-html',
    applyButton: 'button#apply-button, button.apply-button, button[class*="apply"], div.apply-btn button',
    companyInfo: 'div.comp-info-detail, div.styles_jhc__comp-info',
    keySkills: 'div.key-skill a.chip, a.chip-primary, div.styles_key-skill a',
    roleDetails: 'div.other-details, div.role-details, div.styles_other-details',
  },

  apply: {
    easyApplyButton: 'button#apply-button, button.apply-button, button[class*="apply"]',
    uploadResumeInput: 'input[type="file"], input[name="resume"]',
    submitButton: 'button[type="submit"], button.submit-btn, button[class*="submit"]',
    chatbotModal: 'div.chatbot_Modal, div.apply-modal, div.styles_apply-modal, div[class*="chatbot"]',
    questionnaireForm: 'form.chatbot_form, form[class*="chatbot"], div.chatbot-body form',
    textInput: 'input[type="text"]:not([readonly]), textarea:not([readonly])',
    radioOption: 'input[type="radio"]',
    dropdownSelect: 'select',
    nextButton: 'button.chatbot_nextBtn, button[class*="next"], button:has-text("Next"), button:has-text("Continue")',
    successMessage: 'div.applied-msg, div.success, div[class*="success"], span:has-text("applied successfully")',
    alreadyApplied: 'span.already-applied, div.applied, span:has-text("Already Applied"), div[class*="already"]',
  },

  login: {
    emailInput: 'input[placeholder*="Email"], input[name="username"], input#usernameField',
    passwordInput: 'input[type="password"], input[name="password"]',
    loginButton: 'button[type="submit"], button:has-text("Login"), button:has-text("Sign in")',
    loggedInIndicator: 'div.nI-gNb-drawer__icon, a[href*="mnjuser"], div[class*="user-icon"], img.nI-gNb-drawer__icon',
  },
} as const;
