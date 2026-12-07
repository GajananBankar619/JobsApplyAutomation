// ABOUTME: Reorders resume bullet points by relevance to a specific job description.
// ABOUTME: Scores each bullet against extracted JD keywords and highlights matched skills.

import type { BulletPoint } from './resumeData.js';
import type { ExtractedKeyword } from '../matcher/keywordExtractor.js';

export interface RankedBullet extends BulletPoint {
  relevanceScore: number;
  highlightedText: string;
}

export class BulletRanker {
  rankBullets(
    bullets: BulletPoint[],
    jdKeywords: ExtractedKeyword[],
  ): RankedBullet[] {
    const keywordMap = new Map<string, ExtractedKeyword>();
    for (const kw of jdKeywords) {
      keywordMap.set(kw.skill, kw);
    }

    const matchedSkillNames: string[] = [];
    for (const kw of jdKeywords) {
      matchedSkillNames.push(kw.skill);
    }

    const ranked: RankedBullet[] = bullets.map((bullet) => {
      let relevanceScore = 0;

      for (const skill of bullet.relatedSkills) {
        const kw = keywordMap.get(skill);
        if (!kw) continue;

        const multiplier = kw.isRequired ? 3 : kw.isNiceToHave ? 1 : 2;
        relevanceScore += kw.frequency * multiplier;
      }

      return {
        ...bullet,
        relevanceScore,
        highlightedText: this.highlightSkills(bullet.text, matchedSkillNames),
      };
    });

    ranked.sort((a, b) => b.relevanceScore - a.relevanceScore);
    return ranked;
  }

  highlightSkills(text: string, matchedSkills: string[]): string {
    let result = text;

    const displayNames: Record<string, string[]> = {
      'playwright': ['Playwright'],
      'selenium': ['Selenium', 'Selenium WebDriver'],
      'typescript': ['TypeScript'],
      'javascript': ['JavaScript'],
      'java': ['Java'],
      'rest-assured': ['REST Assured'],
      'postman': ['Postman'],
      'jenkins': ['Jenkins'],
      'testng': ['TestNG'],
      'bdd-cucumber': ['BDD', 'Cucumber'],
      'api-testing': ['API'],
      'regression-testing': ['regression'],
      'cross-browser-testing': ['cross-browser'],
      'e2e-testing': ['end-to-end', 'E2E'],
      'functional-testing': ['functional'],
      'test-automation': ['automation', 'automated'],
      'ci-cd': ['CI', 'CI/CD', 'pipeline'],
      'jira': ['Jira'],
      'azure-devops': ['Azure DevOps'],
      'git': ['Git'],
      'github': ['GitHub'],
      'maven': ['Maven'],
      'agile': ['Agile'],
      'scrum': ['Scrum'],
      'mentoring': ['Mentored', 'mentoring'],
      'pom': ['Page Object Model', 'POM'],
    };

    for (const skill of matchedSkills) {
      const names = displayNames[skill];
      if (!names) continue;

      for (const name of names) {
        const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = new RegExp(`\\b(${escaped})\\b`, 'g');
        result = result.replace(regex, '<strong>$1</strong>');
      }
    }

    return result;
  }
}
