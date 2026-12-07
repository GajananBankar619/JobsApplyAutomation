// ABOUTME: Scores a job description against the user's skill profile.
// ABOUTME: Produces a 0-100 match score with breakdown of matched, missing, and bonus skills.

import { KeywordExtractor } from './keywordExtractor.js';
import { type UserProfile } from './userProfile.js';
import { SKILL_TAXONOMY, type SkillEntry } from './skillTaxonomy.js';

export interface MatchScore {
  overallScore: number;
  matchedSkills: string[];
  missingSkills: string[];
  bonusSkills: string[];
  experienceMatch: boolean;
  categoryBreakdown: Record<string, number>;
}

interface ScoringWeights {
  requiredSkillMatch: number;
  niceToHaveMatch: number;
  missingSkillPenalty: number;
  experienceMatch: number;
  primaryToolBonus: number;
}

const DEFAULT_WEIGHTS: ScoringWeights = {
  requiredSkillMatch: 10,
  niceToHaveMatch: 3,
  missingSkillPenalty: 5,
  experienceMatch: 15,
  primaryToolBonus: 20,
};

function getSkillWeight(canonical: string): number {
  const entry = SKILL_TAXONOMY.find(e => e.canonical === canonical);
  return entry?.weight ?? 0.5;
}

export class JobScorer {
  private allUserSkills: Set<string>;
  private primarySet: Set<string>;
  private secondarySet: Set<string>;
  private weights: ScoringWeights;

  constructor(
    private userProfile: UserProfile,
    private extractor: KeywordExtractor,
    weights?: Partial<ScoringWeights>,
  ) {
    this.primarySet = new Set(userProfile.primarySkills);
    this.secondarySet = new Set(userProfile.secondarySkills);
    this.allUserSkills = new Set([...userProfile.primarySkills, ...userProfile.secondarySkills]);
    this.weights = { ...DEFAULT_WEIGHTS, ...weights };
  }

  score(jobDescription: string): MatchScore {
    const keywords = this.extractor.extract(jobDescription);
    const experienceRange = this.extractor.extractExperienceYears(jobDescription);

    const matchedSkills: string[] = [];
    const missingSkills: string[] = [];
    const bonusSkills: string[] = [];
    const categoryScores: Record<string, { matched: number; total: number }> = {};

    let rawScore = 0;
    let maxPossible = 0;

    for (const kw of keywords) {
      const skillWeight = getSkillWeight(kw.skill);
      const entry = SKILL_TAXONOMY.find(e => e.canonical === kw.skill);
      const category = entry?.category ?? 'other';

      if (!categoryScores[category]) {
        categoryScores[category] = { matched: 0, total: 0 };
      }

      if (kw.isRequired && !kw.isNiceToHave) {
        categoryScores[category].total++;
        maxPossible += this.weights.requiredSkillMatch;

        if (this.primarySet.has(kw.skill)) {
          rawScore += this.weights.requiredSkillMatch * skillWeight;
          matchedSkills.push(kw.skill);
          categoryScores[category].matched++;
        } else if (this.secondarySet.has(kw.skill)) {
          rawScore += this.weights.requiredSkillMatch * 0.7 * skillWeight;
          matchedSkills.push(kw.skill);
          categoryScores[category].matched++;
        } else {
          rawScore -= this.weights.missingSkillPenalty;
          missingSkills.push(kw.skill);
        }
      } else if (kw.isNiceToHave) {
        if (this.allUserSkills.has(kw.skill)) {
          rawScore += this.weights.niceToHaveMatch * skillWeight;
          bonusSkills.push(kw.skill);
          categoryScores[category].matched++;
        }
        categoryScores[category].total++;
      }
    }

    const experienceMatch = this.checkExperienceMatch(experienceRange);
    maxPossible += this.weights.experienceMatch;
    if (experienceMatch) {
      rawScore += this.weights.experienceMatch;
    }

    const playwrightInJd = keywords.some(kw => kw.skill === 'playwright');
    maxPossible += this.weights.primaryToolBonus;
    if (playwrightInJd && this.primarySet.has('playwright')) {
      rawScore += this.weights.primaryToolBonus;
    }

    rawScore = Math.max(rawScore, 0);
    maxPossible = Math.max(maxPossible, 1);
    const overallScore = Math.min(Math.round((rawScore / maxPossible) * 100), 100);

    const categoryBreakdown: Record<string, number> = {};
    for (const [cat, counts] of Object.entries(categoryScores)) {
      categoryBreakdown[cat] = counts.total > 0
        ? Math.round((counts.matched / counts.total) * 100)
        : 0;
    }

    return {
      overallScore,
      matchedSkills: [...new Set(matchedSkills)],
      missingSkills: [...new Set(missingSkills)],
      bonusSkills: [...new Set(bonusSkills)],
      experienceMatch,
      categoryBreakdown,
    };
  }

  private checkExperienceMatch(range: { min: number; max: number } | null): boolean {
    if (!range) return true;
    const userExp = this.userProfile.experienceYears;
    return userExp >= range.min && userExp <= range.max;
  }
}
