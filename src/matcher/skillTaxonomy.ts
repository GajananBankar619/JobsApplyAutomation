// ABOUTME: Hand-curated skill dictionary for QA/SDET domain with synonyms.
// ABOUTME: Maps canonical skill names to categories, weights, and alternate spellings for keyword matching.

export interface SkillEntry {
  canonical: string;
  category: 'tool' | 'language' | 'framework' | 'methodology' | 'platform' | 'soft_skill';
  weight: number;
  synonyms: string[];
}

export const SKILL_TAXONOMY: SkillEntry[] = [
  // Tools
  {
    canonical: 'playwright',
    category: 'tool',
    weight: 1.0,
    synonyms: ['playwright', 'playwright.dev', 'ms playwright', 'microsoft playwright', 'playwright test'],
  },
  {
    canonical: 'selenium',
    category: 'tool',
    weight: 0.9,
    synonyms: ['selenium', 'selenium webdriver', 'selenium grid', 'webdriver', 'selenium ide', 'selenium rc'],
  },
  {
    canonical: 'rest-assured',
    category: 'tool',
    weight: 0.9,
    synonyms: ['rest assured', 'rest-assured', 'restassured', 'io.restassured'],
  },
  {
    canonical: 'postman',
    category: 'tool',
    weight: 0.8,
    synonyms: ['postman', 'postman api', 'postman collections', 'postman newman'],
  },
  {
    canonical: 'cypress',
    category: 'tool',
    weight: 0.7,
    synonyms: ['cypress', 'cypress.io', 'cypress test'],
  },
  {
    canonical: 'appium',
    category: 'tool',
    weight: 0.6,
    synonyms: ['appium', 'appium server', 'appium inspector'],
  },
  {
    canonical: 'jmeter',
    category: 'tool',
    weight: 0.5,
    synonyms: ['jmeter', 'apache jmeter', 'jmeter scripts'],
  },
  {
    canonical: 'gatling',
    category: 'tool',
    weight: 0.5,
    synonyms: ['gatling', 'gatling tool', 'gatling load test'],
  },
  {
    canonical: 'cucumber',
    category: 'tool',
    weight: 0.8,
    synonyms: ['cucumber', 'cucumber bdd', 'cucumber gherkin', 'gherkin'],
  },
  {
    canonical: 'testng',
    category: 'tool',
    weight: 0.8,
    synonyms: ['testng', 'test ng', 'testing'],
  },
  {
    canonical: 'junit',
    category: 'tool',
    weight: 0.6,
    synonyms: ['junit', 'junit5', 'junit4', 'junit 5', 'junit 4'],
  },
  {
    canonical: 'mocha',
    category: 'tool',
    weight: 0.5,
    synonyms: ['mocha', 'mochajs', 'mocha.js'],
  },
  {
    canonical: 'jest',
    category: 'tool',
    weight: 0.6,
    synonyms: ['jest', 'jestjs', 'jest.js'],
  },
  {
    canonical: 'webdriverio',
    category: 'tool',
    weight: 0.6,
    synonyms: ['webdriverio', 'wdio', 'webdriver.io', 'webdriver io'],
  },
  {
    canonical: 'karate',
    category: 'tool',
    weight: 0.5,
    synonyms: ['karate', 'karate dsl', 'karate framework'],
  },
  {
    canonical: 'newman',
    category: 'tool',
    weight: 0.5,
    synonyms: ['newman', 'postman newman'],
  },
  {
    canonical: 'swagger',
    category: 'tool',
    weight: 0.5,
    synonyms: ['swagger', 'openapi', 'swagger ui'],
  },
  {
    canonical: 'charles-proxy',
    category: 'tool',
    weight: 0.4,
    synonyms: ['charles proxy', 'charles', 'fiddler'],
  },
  {
    canonical: 'browserstack',
    category: 'tool',
    weight: 0.5,
    synonyms: ['browserstack', 'browser stack', 'saucelabs', 'sauce labs', 'lambdatest'],
  },

  // Languages
  {
    canonical: 'typescript',
    category: 'language',
    weight: 1.0,
    synonyms: ['typescript', 'ts', 'type script'],
  },
  {
    canonical: 'javascript',
    category: 'language',
    weight: 1.0,
    synonyms: ['javascript', 'js', 'java script', 'ecmascript', 'es6', 'es2015'],
  },
  {
    canonical: 'java',
    category: 'language',
    weight: 0.9,
    synonyms: ['java', 'core java', 'java 8', 'java 11', 'java 17'],
  },
  {
    canonical: 'python',
    category: 'language',
    weight: 0.6,
    synonyms: ['python', 'python3', 'python 3'],
  },
  {
    canonical: 'csharp',
    category: 'language',
    weight: 0.5,
    synonyms: ['c#', 'csharp', 'c sharp', '.net', 'dotnet'],
  },
  {
    canonical: 'sql',
    category: 'language',
    weight: 0.6,
    synonyms: ['sql', 'mysql', 'postgresql', 'postgres', 'oracle sql', 'sql server', 'mssql', 'tsql'],
  },

  // Frameworks / Patterns
  {
    canonical: 'page-object-model',
    category: 'framework',
    weight: 0.8,
    synonyms: ['page object model', 'pom', 'page object pattern', 'page objects'],
  },
  {
    canonical: 'bdd',
    category: 'framework',
    weight: 0.8,
    synonyms: ['bdd', 'behavior driven development', 'behaviour driven development', 'behavior driven'],
  },
  {
    canonical: 'tdd',
    category: 'framework',
    weight: 0.6,
    synonyms: ['tdd', 'test driven development', 'test driven'],
  },
  {
    canonical: 'hybrid-framework',
    category: 'framework',
    weight: 0.7,
    synonyms: ['hybrid framework', 'hybrid automation framework', 'hybrid test framework'],
  },
  {
    canonical: 'data-driven',
    category: 'framework',
    weight: 0.6,
    synonyms: ['data driven', 'data-driven', 'data driven testing', 'data driven framework'],
  },
  {
    canonical: 'keyword-driven',
    category: 'framework',
    weight: 0.5,
    synonyms: ['keyword driven', 'keyword-driven', 'keyword driven testing'],
  },

  // CI/CD & DevOps
  {
    canonical: 'jenkins',
    category: 'platform',
    weight: 0.8,
    synonyms: ['jenkins', 'jenkins ci', 'jenkins pipeline', 'jenkinsfile'],
  },
  {
    canonical: 'github-actions',
    category: 'platform',
    weight: 0.6,
    synonyms: ['github actions', 'github action', 'gh actions'],
  },
  {
    canonical: 'gitlab-ci',
    category: 'platform',
    weight: 0.5,
    synonyms: ['gitlab ci', 'gitlab-ci', 'gitlab ci/cd', 'gitlab pipeline'],
  },
  {
    canonical: 'azure-devops',
    category: 'platform',
    weight: 0.7,
    synonyms: ['azure devops', 'azure pipelines', 'azure pipeline', 'ado', 'vsts', 'tfs'],
  },
  {
    canonical: 'docker',
    category: 'platform',
    weight: 0.6,
    synonyms: ['docker', 'dockerfile', 'docker compose', 'docker-compose', 'containerization'],
  },
  {
    canonical: 'kubernetes',
    category: 'platform',
    weight: 0.5,
    synonyms: ['kubernetes', 'k8s', 'kubectl', 'helm'],
  },
  {
    canonical: 'aws',
    category: 'platform',
    weight: 0.5,
    synonyms: ['aws', 'amazon web services', 'ec2', 's3', 'lambda', 'aws cloud'],
  },
  {
    canonical: 'azure',
    category: 'platform',
    weight: 0.5,
    synonyms: ['azure', 'microsoft azure', 'azure cloud'],
  },
  {
    canonical: 'gcp',
    category: 'platform',
    weight: 0.4,
    synonyms: ['gcp', 'google cloud', 'google cloud platform'],
  },

  // Methodologies / Testing Types
  {
    canonical: 'agile',
    category: 'methodology',
    weight: 0.7,
    synonyms: ['agile', 'agile methodology', 'agile testing', 'agile sdlc'],
  },
  {
    canonical: 'scrum',
    category: 'methodology',
    weight: 0.7,
    synonyms: ['scrum', 'scrum master', 'scrum team', 'sprint'],
  },
  {
    canonical: 'kanban',
    category: 'methodology',
    weight: 0.4,
    synonyms: ['kanban', 'kanban board'],
  },
  {
    canonical: 'test-automation',
    category: 'methodology',
    weight: 1.0,
    synonyms: ['test automation', 'automation testing', 'automated testing', 'qa automation', 'automation engineer'],
  },
  {
    canonical: 'regression-testing',
    category: 'methodology',
    weight: 0.9,
    synonyms: ['regression testing', 'regression test', 'regression suite', 'regression'],
  },
  {
    canonical: 'e2e-testing',
    category: 'methodology',
    weight: 0.9,
    synonyms: ['end to end testing', 'e2e testing', 'e2e', 'end-to-end', 'end to end'],
  },
  {
    canonical: 'cross-browser-testing',
    category: 'methodology',
    weight: 0.8,
    synonyms: ['cross browser testing', 'cross-browser', 'cross browser', 'multi browser', 'browser compatibility'],
  },
  {
    canonical: 'functional-testing',
    category: 'methodology',
    weight: 0.8,
    synonyms: ['functional testing', 'functional test', 'functional tests'],
  },
  {
    canonical: 'api-testing',
    category: 'methodology',
    weight: 0.9,
    synonyms: ['api testing', 'api test', 'api automation', 'rest api testing', 'web services testing'],
  },
  {
    canonical: 'performance-testing',
    category: 'methodology',
    weight: 0.5,
    synonyms: ['performance testing', 'load testing', 'stress testing', 'performance test'],
  },
  {
    canonical: 'smoke-testing',
    category: 'methodology',
    weight: 0.6,
    synonyms: ['smoke testing', 'smoke test', 'sanity testing', 'sanity test', 'bvt'],
  },
  {
    canonical: 'integration-testing',
    category: 'methodology',
    weight: 0.7,
    synonyms: ['integration testing', 'integration test', 'integration tests'],
  },
  {
    canonical: 'manual-testing',
    category: 'methodology',
    weight: 0.4,
    synonyms: ['manual testing', 'manual test', 'manual tester'],
  },
  {
    canonical: 'ci-cd',
    category: 'methodology',
    weight: 0.8,
    synonyms: ['ci/cd', 'ci cd', 'continuous integration', 'continuous delivery', 'continuous deployment', 'cicd'],
  },

  // Platforms / Tools
  {
    canonical: 'jira',
    category: 'platform',
    weight: 0.7,
    synonyms: ['jira', 'jira software', 'atlassian jira'],
  },
  {
    canonical: 'confluence',
    category: 'platform',
    weight: 0.4,
    synonyms: ['confluence', 'atlassian confluence'],
  },
  {
    canonical: 'git',
    category: 'platform',
    weight: 0.7,
    synonyms: ['git', 'github', 'gitlab', 'bitbucket', 'version control', 'source control'],
  },
  {
    canonical: 'maven',
    category: 'platform',
    weight: 0.6,
    synonyms: ['maven', 'apache maven', 'mvn'],
  },
  {
    canonical: 'gradle',
    category: 'platform',
    weight: 0.5,
    synonyms: ['gradle', 'gradle build'],
  },
  {
    canonical: 'npm',
    category: 'platform',
    weight: 0.5,
    synonyms: ['npm', 'node package manager', 'yarn', 'pnpm'],
  },

  // Soft Skills
  {
    canonical: 'mentoring',
    category: 'soft_skill',
    weight: 0.5,
    synonyms: ['mentoring', 'mentor', 'coaching', 'training', 'knowledge sharing'],
  },
  {
    canonical: 'leadership',
    category: 'soft_skill',
    weight: 0.6,
    synonyms: ['leadership', 'team lead', 'lead', 'leading', 'team management'],
  },
  {
    canonical: 'communication',
    category: 'soft_skill',
    weight: 0.4,
    synonyms: ['communication', 'stakeholder communication', 'cross-functional collaboration'],
  },
];

export function findSkill(text: string): SkillEntry | null {
  const lower = text.toLowerCase().trim();
  for (const entry of SKILL_TAXONOMY) {
    if (entry.canonical === lower) return entry;
    for (const synonym of entry.synonyms) {
      if (synonym.toLowerCase() === lower) return entry;
    }
  }
  return null;
}
