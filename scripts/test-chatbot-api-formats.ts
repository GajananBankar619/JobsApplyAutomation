// ABOUTME: Tests different payload formats for submitting chatbot answers via API.
// ABOUTME: Tries multiple payload structures to discover the correct answer submission protocol.

import { chromium, type Request } from 'playwright';
import fs from 'node:fs';

const SESSION_PATH = 'data/sessions/naukri.json';
const APPLY_URL = 'https://www.naukri.com/cloudgateway-workflow/workflow-services/apply-workflow/v1/apply';
const JOB_URL = process.argv[2] ?? 'https://www.naukri.com/job-listings-sdet-automation-test-engineer-dataceria-software-solutions-pune-bengaluru-5-to-8-years-191126019564';

async function main() {
  const session = JSON.parse(fs.readFileSync(SESSION_PATH, 'utf8'));
  const browser = await chromium.launch({ headless: false, channel: 'chrome' });
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    viewport: { width: 1366, height: 768 },
    locale: 'en-IN',
    timezoneId: 'Asia/Kolkata',
    storageState: session,
  });

  const page = await context.newPage();

  // Capture access token
  let token = '';
  page.on('request', (req: Request) => {
    if (token) return;
    const auth = req.headers()['authorization'];
    if (auth?.startsWith('ACCESSTOKEN')) {
      token = auth.replace(/^ACCESSTOKEN\s*=\s*/, '').trim();
    }
  });

  // Navigate to the job page to establish context
  console.log('Navigating to job page...');
  await page.goto(JOB_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(5000);

  if (!token) {
    const cookies = await page.context().cookies();
    for (const c of cookies) {
      if (c.value.length > 100 && c.value.startsWith('eyJ')) { token = c.value; break; }
    }
  }
  console.log('Token:', token ? 'captured' : 'MISSING');

  // Extract jobId from URL
  const jobId = JOB_URL.match(/-(\d{10,})/)?.[1];
  if (!jobId) { console.error('No job ID in URL'); await browser.close(); return; }
  console.log('Job ID:', jobId);

  // Helper to call the API
  async function callApi(payload: Record<string, unknown>, label: string) {
    console.log(`\n========== ${label} ==========`);
    console.log('Payload:', JSON.stringify(payload, null, 2).slice(0, 1000));

    const result = await page.evaluate(async ({ url, body, tkn }) => {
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
    }, { url: APPLY_URL, body: payload, tkn: token });

    console.log(`HTTP ${result.status}`);

    try {
      const data = JSON.parse(result.body);
      // Show key response fields
      if (data.jobs?.[0]?.status === 200) {
        console.log('>>> SUCCESS:', data.jobs[0].message);
        return 'success';
      }
      if (data.jobs?.[0]?.questionnaire?.length) {
        console.log(`>>> QUESTIONNAIRE: ${data.jobs[0].questionnaire.length} questions returned again`);
      }
      if (data.chatbotResponse) {
        const cb = data.chatbotResponse;
        console.log(`>>> Node: ${cb.currentNodeName} | Leaf: ${cb.isLeafNode} | Committed: ${cb.dataCommitted}`);
        console.log(`>>> Session: ${cb.conversation_session_id}`);
        if (cb.speechResponse) {
          for (const sr of cb.speechResponse) {
            console.log(`>>> Speech: "${sr.response?.slice(0, 120)}"`);
          }
        }
        if (cb.applyData) {
          console.log(`>>> ApplyData: ${JSON.stringify(cb.applyData).slice(0, 300)}`);
        }
      }
      if (data.statusCode !== 0) {
        console.log(`>>> Error statusCode: ${data.statusCode}`);
      }
      // Show raw for unexpected responses
      if (!data.chatbotResponse && !data.jobs?.[0]?.questionnaire && data.jobs?.[0]?.status !== 200) {
        console.log('>>> Raw:', result.body.slice(0, 500));
      }
      return data;
    } catch {
      console.log('>>> Raw:', result.body.slice(0, 500));
      return null;
    }
  }

  // Step 1: Get the initial chatbot response (flowtype: "show")
  const basePayload = {
    strJobsarr: [jobId],
    logstr: '----F-0-1---',
    flowtype: 'show',
    crossdomain: true,
    jquery: 1,
    rdxMsgId: '',
    chatBotSDK: true,
    mandatory_skills: [],
    optional_skills: [],
    applyTypeId: '107',
    closebtn: 'y',
    applySrc: '----F-0-1---',
    sid: '',
    mid: '',
  };

  const initialData = await callApi(basePayload, 'STEP 1: Initial apply (flowtype: show)');
  if (initialData === 'success') {
    console.log('\n>>> Job applied directly — no questionnaire. Done!');
    await browser.close();
    return;
  }

  // Extract session and questionnaire from the initial response
  const chatbot = (initialData as any)?.chatbotResponse;
  const questionnaire = (initialData as any)?.jobs?.[0]?.questionnaire;
  if (!chatbot || !questionnaire) {
    console.log('\n>>> No chatbot response or questionnaire. Cannot test formats.');
    await browser.close();
    return;
  }

  const sessionId = chatbot.conversation_session_id;
  const conversationName = chatbot.currentConversationName;
  console.log(`\nSession: ${sessionId}`);
  console.log(`Conversation: ${conversationName}`);
  console.log(`Questions: ${questionnaire.length}`);

  // Build answers for all questions
  const answers: Record<string, string> = {};
  for (const q of questionnaire) {
    const cat = (q.category ?? '').toLowerCase();
    const name = q.questionName.toLowerCase();
    let answer = '6';
    if (cat.includes('current_ctc') || name.includes('current ctc')) answer = '11';
    else if (cat.includes('expected') || name.includes('expected ctc')) answer = '17';
    else if (cat.includes('notice') || name.includes('notice')) answer = '30 days';
    else if (cat.includes('location') || name.includes('location')) answer = 'Pune';
    else if (name.includes('resign') || name.includes('last working')) answer = 'No, 30 days notice';
    else if (cat.includes('experience') || name.includes('experience') || name.includes('years')) {
      answer = q.prefillData?.[0] ?? '5';
    }
    answers[q.questionId] = answer;
    console.log(`  Q${q.questionId}: "${q.questionName.slice(0, 60)}" -> "${answer}"`);
  }

  // ==========================================
  // Try different payload formats
  // ==========================================

  // Format A: Same endpoint, flowtype: "submit", questionnaire array with answers
  await callApi({
    ...basePayload,
    flowtype: 'submit',
    questionnaire: questionnaire.map((q: any) => ({
      questionId: q.questionId,
      answer: answers[q.questionId],
    })),
  }, 'FORMAT A: flowtype=submit + questionnaire[{questionId,answer}]');

  await page.waitForTimeout(1000);

  // Format B: Include conversation_session_id in the payload
  await callApi({
    ...basePayload,
    flowtype: 'submit',
    conversation_session_id: sessionId,
    currentConversationName: conversationName,
    questionnaire: questionnaire.map((q: any) => ({
      questionId: q.questionId,
      answer: answers[q.questionId],
    })),
  }, 'FORMAT B: flowtype=submit + session + conversation + questionnaire');

  await page.waitForTimeout(1000);

  // Format C: Send answers as applyData structure
  await callApi({
    ...basePayload,
    flowtype: 'submit',
    conversation_session_id: sessionId,
    applyData: {
      [jobId]: {
        answers,
      },
    },
  }, 'FORMAT C: flowtype=submit + session + applyData');

  await page.waitForTimeout(1000);

  // Format D: Try "chat" flowtype with just the first answer
  await callApi({
    ...basePayload,
    flowtype: 'chat',
    conversation_session_id: sessionId,
    currentNodeName: 'apply0',
    text: answers[questionnaire[0].questionId],
  }, 'FORMAT D: flowtype=chat + node + text (single answer)');

  await page.waitForTimeout(1000);

  // Format E: Try "respond" flowtype
  await callApi({
    ...basePayload,
    flowtype: 'respond',
    conversation_session_id: sessionId,
    currentNodeName: 'apply0',
    currentConversationName: conversationName,
    answer: answers[questionnaire[0].questionId],
  }, 'FORMAT E: flowtype=respond + node + answer');

  await page.waitForTimeout(1000);

  // Format F: Flat answers in payload root
  await callApi({
    ...basePayload,
    flowtype: 'submit',
    ...answers,
  }, 'FORMAT F: flowtype=submit + flat answer fields in payload root');

  await page.waitForTimeout(1000);

  // Format G: Try applyData with answer option IDs for radio questions
  // Some questions have answerOption maps — use the option ID, not text
  const idAnswers: Record<string, string> = {};
  for (const q of questionnaire) {
    if (q.answerOption && Object.keys(q.answerOption).length > 0) {
      // Use option ID
      for (const [optId, optText] of Object.entries(q.answerOption)) {
        if ((optText as string).toLowerCase().includes(answers[q.questionId].toLowerCase())) {
          idAnswers[q.questionId] = optId;
          break;
        }
      }
      if (!idAnswers[q.questionId]) idAnswers[q.questionId] = Object.keys(q.answerOption)[0];
    } else {
      idAnswers[q.questionId] = answers[q.questionId];
    }
  }

  await callApi({
    ...basePayload,
    flowtype: 'submit',
    conversation_session_id: sessionId,
    questionnaire: questionnaire.map((q: any) => ({
      questionId: q.questionId,
      questionName: q.questionName,
      answer: idAnswers[q.questionId],
      questionType: q.questionType,
    })),
  }, 'FORMAT G: flowtype=submit + session + full questionnaire with names and types');

  await page.waitForTimeout(1000);

  // Format H: Try a completely different endpoint — chatbot conversation endpoint
  const CHATBOT_URL = 'https://www.naukri.com/cloudgateway-workflow/workflow-services/apply-workflow/v1/chatbot/respond';
  console.log('\n========== FORMAT H: Separate chatbot endpoint ==========');
  const hResult = await page.evaluate(async ({ url, body, tkn }) => {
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
  }, {
    url: CHATBOT_URL,
    body: {
      conversation_session_id: sessionId,
      currentConversationName: conversationName,
      currentNodeName: 'apply0',
      text: answers[questionnaire[0].questionId],
      jobId,
    },
    tkn: token,
  });
  console.log(`HTTP ${hResult.status}: ${hResult.body.slice(0, 500)}`);

  // Format I: Try the apply endpoint with individual answer per call (conversation step by step)
  console.log('\n========== FORMAT I: Step-by-step conversation ==========');
  for (let i = 0; i < Math.min(2, questionnaire.length); i++) {
    const q = questionnaire[i];
    const nodeName = `apply${i}`;

    const stepPayload = {
      strJobsarr: [jobId],
      flowtype: 'chat',
      chatBotSDK: true,
      conversation_session_id: sessionId,
      currentConversationName: conversationName,
      currentNodeName: nodeName,
      selectedOption: answers[q.questionId],
      text: answers[q.questionId],
    };

    const stepResult = await callApi(stepPayload, `FORMAT I step ${i}: node=${nodeName}, answer="${answers[q.questionId]}"`);
    await page.waitForTimeout(1000);

    // Update session from response if it changed
    if (stepResult && typeof stepResult === 'object') {
      const sr = stepResult as any;
      if (sr.chatbotResponse?.currentNodeName) {
        console.log(`  Node advanced to: ${sr.chatbotResponse.currentNodeName}`);
      }
    }
  }

  // Format J: Try with applyRedirectUrl
  const redirectUrl = (initialData as any)?.applyRedirectUrl;
  if (redirectUrl) {
    console.log('\n========== FORMAT J: Direct call to applyRedirectUrl ==========');
    console.log('URL:', redirectUrl);
    const jResult = await page.evaluate(async ({ url }) => {
      const res = await fetch(url, { method: 'GET', credentials: 'include' });
      return { status: res.status, url: res.url, body: (await res.text()).slice(0, 500) };
    }, { url: redirectUrl });
    console.log(`HTTP ${jResult.status} (redirected to: ${jResult.url})`);
    console.log(`Body: ${jResult.body.slice(0, 300)}`);
  }

  console.log('\n========== ALL TESTS COMPLETE ==========');
  await browser.close();
}

main().catch(err => { console.error(err); process.exit(1); });
