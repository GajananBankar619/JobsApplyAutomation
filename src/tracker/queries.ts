// ABOUTME: Higher-level query helpers for filtering and aggregating application records.
// ABOUTME: Provides stats summaries and flexible filtering for the track command.

import { ApplicationStatus, type ApplicationRecord } from './types.js';

export interface TrackingStats {
  total: number;
  byStatus: Record<string, number>;
  bySource: Record<string, number>;
  avgMatchScore: number;
  topCompanies: { company: string; count: number }[];
  appliedToday: number;
  appliedThisWeek: number;
}

export interface FilterOptions {
  status?: ApplicationStatus;
  source?: string;
  minScore?: number;
  company?: string;
  dateFrom?: string;
  dateTo?: string;
}

function startOfDay(date: Date): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

function startOfWeek(date: Date): Date {
  const d = startOfDay(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  d.setDate(diff);
  return d;
}

export function getStats(records: ApplicationRecord[]): TrackingStats {
  const byStatus: Record<string, number> = {};
  const bySource: Record<string, number> = {};
  const companyCounts: Record<string, number> = {};
  let scoreSum = 0;
  let scoreCount = 0;
  let appliedToday = 0;
  let appliedThisWeek = 0;

  const now = new Date();
  const todayStart = startOfDay(now).toISOString();
  const weekStart = startOfWeek(now).toISOString();

  for (const record of records) {
    byStatus[record.status] = (byStatus[record.status] ?? 0) + 1;
    bySource[record.source] = (bySource[record.source] ?? 0) + 1;

    if (record.matchScore > 0) {
      scoreSum += record.matchScore;
      scoreCount++;
    }

    if (record.company) {
      companyCounts[record.company] = (companyCounts[record.company] ?? 0) + 1;
    }

    if (record.appliedAt) {
      if (record.appliedAt >= todayStart) appliedToday++;
      if (record.appliedAt >= weekStart) appliedThisWeek++;
    }
  }

  const topCompanies = Object.entries(companyCounts)
    .map(([company, count]) => ({ company, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  return {
    total: records.length,
    byStatus,
    bySource,
    avgMatchScore: scoreCount > 0 ? Math.round(scoreSum / scoreCount) : 0,
    topCompanies,
    appliedToday,
    appliedThisWeek,
  };
}

export function filterApplications(
  records: ApplicationRecord[],
  filters: FilterOptions,
): ApplicationRecord[] {
  return records.filter((r) => {
    if (filters.status && r.status !== filters.status) return false;
    if (filters.source && r.source !== filters.source) return false;
    if (filters.minScore !== undefined && r.matchScore < filters.minScore) return false;
    if (filters.company && !r.company.toLowerCase().includes(filters.company.toLowerCase()))
      return false;
    if (filters.dateFrom && r.scrapedAt < filters.dateFrom) return false;
    if (filters.dateTo && r.scrapedAt > filters.dateTo) return false;
    return true;
  });
}
