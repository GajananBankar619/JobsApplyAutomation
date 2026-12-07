// ABOUTME: Extracts skill keywords from job description text using the skill taxonomy.
// ABOUTME: Detects required vs nice-to-have sections and counts keyword frequency.

import { type SkillEntry } from './skillTaxonomy.js';

export interface ExtractedKeyword {
  skill: string;
  frequency: number;
  context: string;
  isRequired: boolean;
  isNiceToHave: boolean;
}

interface TextSection {
  text: string;
  type: 'required' | 'preferred' | 'other';
}

const REQUIRED_HEADERS = /(?:must have|required|requirements|mandatory|essential|qualifications|what you need|what we need|skills required|technical skills|key skills)/i;
const PREFERRED_HEADERS = /(?:nice to have|preferred|good to have|bonus|desirable|additionally|plus|advantageous)/i;
const SECTION_BOUNDARY = /(?:^|\n)\s*(?:#{1,3}\s+|[A-Z][A-Za-z\s]{2,40}:\s*$|\*{2}[A-Z])/m;

function stripHtml(text: string): string {
  return text.replace(/<[^>]+>/g, ' ');
}

function normalizeText(text: string): string {
  return stripHtml(text).replace(/\s+/g, ' ').trim();
}

function splitIntoSections(text: string): TextSection[] {
  const lines = text.split('\n');
  const sections: TextSection[] = [];
  let currentType: TextSection['type'] = 'other';
  let currentLines: string[] = [];

  for (const line of lines) {
    if (REQUIRED_HEADERS.test(line)) {
      if (currentLines.length > 0) {
        sections.push({ text: currentLines.join('\n'), type: currentType });
      }
      currentType = 'required';
      currentLines = [line];
    } else if (PREFERRED_HEADERS.test(line)) {
      if (currentLines.length > 0) {
        sections.push({ text: currentLines.join('\n'), type: currentType });
      }
      currentType = 'preferred';
      currentLines = [line];
    } else {
      currentLines.push(line);
    }
  }

  if (currentLines.length > 0) {
    sections.push({ text: currentLines.join('\n'), type: currentType });
  }

  return sections;
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractSentence(text: string, matchIndex: number): string {
  const before = text.lastIndexOf('.', matchIndex);
  const after = text.indexOf('.', matchIndex);
  const start = before === -1 ? Math.max(0, matchIndex - 80) : before + 1;
  const end = after === -1 ? Math.min(text.length, matchIndex + 80) : after + 1;
  return text.slice(start, end).trim();
}

export class KeywordExtractor {
  constructor(private taxonomy: SkillEntry[]) {}

  extract(jobDescriptionText: string): ExtractedKeyword[] {
    const normalized = normalizeText(jobDescriptionText);
    const sections = splitIntoSections(jobDescriptionText);
    const keywordMap = new Map<string, ExtractedKeyword>();

    for (const entry of this.taxonomy) {
      const allTerms = [entry.canonical, ...entry.synonyms];
      let totalFrequency = 0;
      let foundInRequired = false;
      let foundInPreferred = false;
      let firstContext = '';

      for (const term of allTerms) {
        const escaped = escapeRegex(term);
        const regex = new RegExp(`\\b${escaped}\\b`, 'gi');

        for (const section of sections) {
          const sectionText = normalizeText(section.text);
          const matches = sectionText.match(regex);
          if (matches) {
            totalFrequency += matches.length;
            if (section.type === 'required') foundInRequired = true;
            if (section.type === 'preferred') foundInPreferred = true;
            if (!firstContext) {
              const idx = sectionText.search(regex);
              if (idx !== -1) {
                firstContext = extractSentence(sectionText, idx);
              }
            }
          }
        }

        const fullMatches = normalized.match(regex);
        if (fullMatches && totalFrequency === 0) {
          totalFrequency = fullMatches.length;
        }
      }

      if (totalFrequency > 0) {
        const existing = keywordMap.get(entry.canonical);
        if (existing) {
          existing.frequency += totalFrequency;
          existing.isRequired = existing.isRequired || foundInRequired;
          existing.isNiceToHave = existing.isNiceToHave || foundInPreferred;
        } else {
          keywordMap.set(entry.canonical, {
            skill: entry.canonical,
            frequency: totalFrequency,
            context: firstContext,
            isRequired: foundInRequired || (!foundInRequired && !foundInPreferred),
            isNiceToHave: foundInPreferred,
          });
        }
      }
    }

    return Array.from(keywordMap.values()).sort((a, b) => b.frequency - a.frequency);
  }

  extractExperienceYears(text: string): { min: number; max: number } | null {
    const normalized = normalizeText(text);

    const rangePattern = /(\d{1,2})\s*[-–to]+\s*(\d{1,2})\s*(?:\+?\s*)?(?:years?|yrs?)/gi;
    const rangeMatch = rangePattern.exec(normalized);
    if (rangeMatch) {
      return { min: parseInt(rangeMatch[1], 10), max: parseInt(rangeMatch[2], 10) };
    }

    const minPattern = /(?:minimum|min|at least)\s*(\d{1,2})\s*(?:\+?\s*)?(?:years?|yrs?)/gi;
    const minMatch = minPattern.exec(normalized);
    if (minMatch) {
      return { min: parseInt(minMatch[1], 10), max: parseInt(minMatch[1], 10) + 5 };
    }

    const plusPattern = /(\d{1,2})\+\s*(?:years?|yrs?)/gi;
    const plusMatch = plusPattern.exec(normalized);
    if (plusMatch) {
      return { min: parseInt(plusMatch[1], 10), max: parseInt(plusMatch[1], 10) + 5 };
    }

    const simplePattern = /(\d{1,2})\s*(?:years?|yrs?)\s*(?:of\s+)?(?:experience|exp)/gi;
    const simpleMatch = simplePattern.exec(normalized);
    if (simpleMatch) {
      const years = parseInt(simpleMatch[1], 10);
      return { min: Math.max(0, years - 2), max: years + 2 };
    }

    return null;
  }
}
