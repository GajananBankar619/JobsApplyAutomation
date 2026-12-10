// ABOUTME: Bypasses Naukri's Neo AI chatbot by calling the apply API directly.
// ABOUTME: Extracts auth token and job skills from browser context, posts to apply endpoint.

import type { Page } from 'playwright';
import { logger } from '../../utils/logger.js';
import { NAUKRI_SELECTORS } from './selectors.js';

export interface DirectApplyResult {
  success: boolean;
  message?: string;
  dailyApplied?: number;
  dailyQuota?: number;
  error?: string;
}

interface QuestionnaireItem {
  questionId: string;
  questionName: string;
  questionType: string;
  isMandatory: boolean;
  categoryType: string | null;
  category?: string;
  answerOption?: Record<string, string>;
  answerOptionsMetadata?: Record<string, { value: string; preferred: boolean }>;
  prefillData?: string[] | null;
}

interface ApplyApiJobResult {
  status?: number;
  message?: string;
  jobId: string;
  isCustom: boolean;
  companyName?: string;
  jobTitle?: string;
  questionnaire?: QuestionnaireItem[];
}

interface ApplyApiResponse {
  statusCode: number;
  jobs: ApplyApiJobResult[];
  quotaDetails?: {
    dailyApplied: number;
    monthlyApplied: number;
    monthlyQuota: number;
    dailyQuota: number;
  };
  applyRedirectUrl?: string;
  flowType: string;
  applyStatus?: Record<string, number>;
  chatbotResponse?: {
    conversation_session_id: string;
    currentConversationName: string;
    currentNodeName: string;
    isLeafNode: boolean;
    dataCommitted: boolean;
  };
}

const APPLY_ENDPOINT =
  'https://www.naukri.com/cloudgateway-workflow/workflow-services/apply-workflow/v1/apply';

export class NaukriDirectApply {
  private capturedToken: string | null = null;

  constructor(
    private page: Page,
    private questionnairePatterns: Record<string, string>,
  ) {}

  startTokenCapture(): void {
    this.page.on('request', (req) => {
      if (this.capturedToken) return;
      const auth = req.headers()['authorization'];
      if (auth?.startsWith('ACCESSTOKEN')) {
        this.capturedToken = auth.replace(/^ACCESSTOKEN\s*=\s*/, '').trim();
        logger.debug('Captured access token from network request.');
      }
    });
  }

  async apply(jobId: string): Promise<DirectApplyResult> {
    const accessToken = this.capturedToken ?? (await this.extractAccessToken());
    if (!accessToken) {
      return { success: false, error: 'Could not extract access token from browser context' };
    }

    const { mandatory, optional } = await this.extractJobSkills();

    const basePayload = {
      strJobsarr: [jobId],
      logstr: '----F-0-1---',
      flowtype: 'show',
      crossdomain: true,
      jquery: 1,
      rdxMsgId: '',
      chatBotSDK: true,
      mandatory_skills: mandatory,
      optional_skills: optional,
      applyTypeId: '107',
      closebtn: 'y',
      applySrc: '----F-0-1---',
      sid: '',
      mid: '',
    };

    try {
      // Step 1: initial apply request
      const firstResponse = await this.postApplyApi(basePayload, accessToken);
      if (!firstResponse.ok) return firstResponse.error;

      const data = firstResponse.data;
      const jobResult = data.jobs?.[0];

      // Case A: immediate success (no questionnaire needed)
      if (jobResult?.status === 200) {
        return this.buildSuccess(jobResult, data);
      }

      // Case B: questionnaire required — answer and resubmit
      if (jobResult?.questionnaire?.length) {
        const sessionId = data.chatbotResponse?.conversation_session_id;
        if (!sessionId) {
          return { success: false, error: 'Questionnaire returned but no conversation session ID' };
        }
        logger.info(`Direct API: ${jobResult.questionnaire.length} question(s) to answer.`);
        return await this.submitWithAnswers(basePayload, jobId, jobResult.questionnaire, sessionId, accessToken);
      }

      return { success: false, error: `Unexpected response: ${JSON.stringify(data).slice(0, 300)}` };
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : String(err) };
    }
  }

  private async postApplyApi(
    payload: Record<string, unknown>,
    token: string,
  ): Promise<{ ok: true; data: ApplyApiResponse } | { ok: false; error: DirectApplyResult }> {
    const response = await this.page.evaluate(
      async ({ url, body, tkn }) => {
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            appid: '121',
            systemid: 'jobseeker',
            clientid: 'd3skt0p',
            authorization: `ACCESSTOKEN = ${tkn}`,
          },
          body: JSON.stringify(body),
        });
        return { status: res.status, body: await res.text() };
      },
      { url: APPLY_ENDPOINT, body: payload, tkn: token },
    );

    if (response.status !== 200) {
      return {
        ok: false,
        error: { success: false, error: `API HTTP ${response.status}: ${response.body.slice(0, 300)}` },
      };
    }

    let data: ApplyApiResponse;
    try {
      data = JSON.parse(response.body);
    } catch {
      return {
        ok: false,
        error: { success: false, error: `Invalid JSON: ${response.body.slice(0, 300)}` },
      };
    }

    if (data.statusCode !== 0) {
      return {
        ok: false,
        error: { success: false, error: `statusCode ${data.statusCode}: ${response.body.slice(0, 300)}` },
      };
    }

    return { ok: true, data };
  }

  private async submitWithAnswers(
    basePayload: Record<string, unknown>,
    jobId: string,
    questions: QuestionnaireItem[],
    sessionId: string,
    token: string,
  ): Promise<DirectApplyResult> {
    const answers: Record<string, string> = {};

    for (const q of questions) {
      const answer = this.resolveAnswer(q);
      if (answer !== null) {
        answers[q.questionId] = answer;
        logger.info(`  Q: "${q.questionName.slice(0, 60)}" -> A: "${answer}"`);
      } else if (q.isMandatory) {
        logger.warn(`No answer for mandatory question: "${q.questionName}"`);
        return { success: false, error: `Unanswered mandatory: ${q.questionName.slice(0, 100)}` };
      }
    }

    logger.info(`Submitting ${Object.keys(answers).length} answer(s) via direct API...`);

    const submitPayload = {
      ...basePayload,
      flowtype: 'submit',
      conversation_session_id: sessionId,
      applyData: {
        [jobId]: { answers },
      },
    };

    const response = await this.postApplyApi(submitPayload, token);
    if (!response.ok) return response.error;

    const jobResult = response.data.jobs?.[0];
    if (jobResult?.status === 200) {
      return this.buildSuccess(jobResult, response.data);
    }

    if (jobResult?.questionnaire?.length) {
      return { success: false, error: 'Questionnaire returned again — answers not accepted' };
    }

    return {
      success: false,
      error: `Submit-with-answers failed: ${JSON.stringify(response.data).slice(0, 300)}`,
    };
  }

  private resolveAnswer(q: QuestionnaireItem): string | null {
    // For radio/dropdown: find the best option ID
    if (q.answerOption && Object.keys(q.answerOption).length > 0) {
      return this.resolveRadioAnswer(q);
    }
    // For text boxes: use pattern matching or category heuristics
    return this.resolveTextAnswer(q);
  }

  private resolveRadioAnswer(q: QuestionnaireItem): string | null {
    const options = q.answerOption!;

    // Try pattern matching first
    const patternAnswer = this.matchQuestionAnswer(q.questionName);
    if (patternAnswer) {
      for (const [id, text] of Object.entries(options)) {
        if (text.toLowerCase().includes(patternAnswer.toLowerCase())) return id;
      }
    }

    // Yes/No heuristics for common questions
    const qLower = q.questionName.toLowerCase();
    const hasYesNo = this.findOptionByText(options, 'yes') !== null;
    if (hasYesNo) {
      if (qLower.includes('relocat') || qLower.includes('available') || qLower.includes('ready to')
        || qLower.includes('willing') || qLower.includes('f2f') || qLower.includes('face to face')
        || qLower.includes('interview') || qLower.includes('join immediately')) {
        return this.findOptionByText(options, 'yes');
      }
    }

    // Text-based heuristics for notice period
    if (qLower.includes('notice period')) {
      return this.findOptionByText(options, '30 days')
        ?? this.findOptionByText(options, '1 month')
        ?? this.findOptionByText(options, '15 days');
    }

    // Text-based experience matching
    if (qLower.includes('experience') || qLower.includes('years')) {
      return this.pickExperienceOption(q);
    }

    // Category-based heuristics
    const cat = (q.category ?? '').toLowerCase();
    if (cat.includes('relocate')) return this.findOptionByText(options, 'yes');
    if (cat.includes('notice_period')) {
      return this.findOptionByText(options, '30 days')
        ?? this.findOptionByText(options, '1 month')
        ?? this.findOptionByText(options, '15 days');
    }

    if (cat.includes('expskill') || cat.includes('expdesig') || cat.includes('exp')) {
      return this.pickExperienceOption(q);
    }

    // Fall back to preferred option (what the recruiter wants)
    if (q.answerOptionsMetadata) {
      for (const [id, meta] of Object.entries(q.answerOptionsMetadata)) {
        if (meta.preferred) return id;
      }
    }

    return null;
  }

  private resolveTextAnswer(q: QuestionnaireItem): string | null {
    const patternAnswer = this.matchQuestionAnswer(q.questionName);
    if (patternAnswer) return patternAnswer;

    // Category-based fallbacks for text boxes
    const cat = (q.category ?? '').toLowerCase();
    if (cat.includes('expectedsal') || cat.includes('expected_ctc')) return '17';
    if (cat.includes('currentsal') || cat.includes('current_ctc')) return '11';
    if (cat.includes('experience')) return '6';

    return null;
  }

  private findOptionByText(options: Record<string, string>, needle: string): string | null {
    for (const [id, text] of Object.entries(options)) {
      if (text.toLowerCase().includes(needle.toLowerCase())) return id;
    }
    return null;
  }

  private pickExperienceOption(q: QuestionnaireItem): string | null {
    // Prefer the option that best matches 6 years of experience
    const options = q.answerOption!;
    // Check prefill data first
    if (q.prefillData?.length) {
      const prefillYears = parseFloat(q.prefillData[0]);
      if (!isNaN(prefillYears)) {
        return this.matchExperienceRange(options, prefillYears);
      }
    }
    return this.matchExperienceRange(options, 6);
  }

  private matchExperienceRange(options: Record<string, string>, years: number): string | null {
    for (const [id, text] of Object.entries(options)) {
      const rangeMatch = text.match(/(\d+)\s*-\s*(\d+)/);
      if (rangeMatch) {
        const [, low, high] = rangeMatch;
        if (years >= parseInt(low) && years <= parseInt(high)) return id;
      }
      if (text.includes('>') || text.includes('more than')) {
        const threshold = parseInt(text.match(/\d+/)?.[0] ?? '999');
        if (years >= threshold) return id;
      }
    }
    // Fall back to last non-"No experience" option if above max range
    const ids = Object.keys(options).filter((id) => !options[id].toLowerCase().includes('no experience'));
    return ids[ids.length - 1] ?? null;
  }

  private buildSuccess(jobResult: ApplyApiJobResult, data: ApplyApiResponse): DirectApplyResult {
    if (data.quotaDetails) {
      logger.info(
        `Quota: ${data.quotaDetails.dailyApplied}/${data.quotaDetails.dailyQuota} daily, ` +
          `${data.quotaDetails.monthlyApplied}/${data.quotaDetails.monthlyQuota} monthly`,
      );
    }
    return {
      success: true,
      message: jobResult.message ?? 'Applied',
      dailyApplied: data.quotaDetails?.dailyApplied,
      dailyQuota: data.quotaDetails?.dailyQuota,
    };
  }

  private matchQuestionAnswer(questionText: string): string | null {
    const normalized = questionText.toLowerCase();
    for (const [pattern, answer] of Object.entries(this.questionnairePatterns)) {
      try {
        if (new RegExp(pattern, 'i').test(normalized)) return answer;
      } catch {
        if (normalized.includes(pattern.toLowerCase())) return answer;
      }
    }
    return null;
  }

  private async extractAccessToken(): Promise<string | null> {
    // Try extracting JWT from in-page storage
    const token = await this.page.evaluate(() => {
      const tryKeys = ['accessToken', 'access_token', 'nauk_at', 'token'];
      for (const key of tryKeys) {
        const val = localStorage.getItem(key);
        if (val && val.length > 100) return val;
      }
      for (const key of tryKeys) {
        const val = sessionStorage.getItem(key);
        if (val && val.length > 100) return val;
      }
      // Scan cookies for JWT-shaped values
      for (const cookie of document.cookie.split(';')) {
        const [, ...rest] = cookie.trim().split('=');
        const value = rest.join('=');
        if (value?.length > 100 && value.startsWith('eyJ')) return value;
      }
      return null;
    });

    if (token) {
      logger.debug('Extracted access token from browser storage.');
      return token;
    }

    // Fallback: Playwright context cookies
    const cookies = await this.page.context().cookies();
    for (const cookie of cookies) {
      if (cookie.value.length > 100 && cookie.value.startsWith('eyJ')) {
        logger.debug(`Extracted access token from cookie: ${cookie.name}`);
        return cookie.value;
      }
    }

    return null;
  }

  private async extractJobSkills(): Promise<{ mandatory: string[]; optional: string[] }> {
    try {
      const skills = await this.page.$$eval(
        NAUKRI_SELECTORS.detail.keySkills,
        (els) => els.map((el) => el.textContent?.trim() ?? '').filter(Boolean),
      );
      return { mandatory: [], optional: skills };
    } catch {
      return { mandatory: [], optional: [] };
    }
  }
}
