// ABOUTME: JSON-file-backed store for tracking job applications.
// ABOUTME: Supports CRUD operations with atomic writes and deduplication by jobId.

import fs from 'fs/promises';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { ApplicationStatus, type ApplicationRecord } from './types.js';

export class ApplicationStore {
  private data: ApplicationRecord[] = [];
  private loaded = false;

  constructor(private filePath: string) {}

  async load(): Promise<void> {
    try {
      const raw = await fs.readFile(this.filePath, 'utf-8');
      this.data = JSON.parse(raw) as ApplicationRecord[];
    } catch {
      this.data = [];
    }
    this.loaded = true;
  }

  private async ensureLoaded(): Promise<void> {
    if (!this.loaded) {
      await this.load();
    }
  }

  async save(): Promise<void> {
    const dir = path.dirname(this.filePath);
    await fs.mkdir(dir, { recursive: true });
    const tmpPath = this.filePath + '.tmp';
    await fs.writeFile(tmpPath, JSON.stringify(this.data, null, 2), 'utf-8');
    await fs.rename(tmpPath, this.filePath);
  }

  async add(record: Partial<ApplicationRecord>): Promise<ApplicationRecord> {
    await this.ensureLoaded();

    const now = new Date().toISOString();
    const full: ApplicationRecord = {
      id: uuidv4(),
      jobId: record.jobId ?? '',
      source: record.source ?? 'naukri',
      url: record.url ?? '',
      title: record.title ?? '',
      company: record.company ?? '',
      location: record.location ?? '',
      salary: record.salary ?? '',
      experience: record.experience ?? '',
      description: record.description ?? '',
      matchScore: record.matchScore ?? 0,
      matchedSkills: record.matchedSkills ?? [],
      missingSkills: record.missingSkills ?? [],
      status: record.status ?? ApplicationStatus.SCRAPED,
      appliedAt: record.appliedAt ?? null,
      scrapedAt: record.scrapedAt ?? now,
      updatedAt: now,
      resumeUsed: record.resumeUsed ?? null,
      notes: record.notes ?? '',
      applyFlowType: record.applyFlowType ?? null,
      error: record.error ?? null,
    };

    this.data.push(full);
    await this.save();
    return full;
  }

  async update(id: string, updates: Partial<ApplicationRecord>): Promise<void> {
    await this.ensureLoaded();

    const index = this.data.findIndex((r) => r.id === id);
    if (index === -1) {
      throw new Error(`Application record not found: ${id}`);
    }

    this.data[index] = {
      ...this.data[index],
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    await this.save();
  }

  async findByJobId(jobId: string): Promise<ApplicationRecord | null> {
    await this.ensureLoaded();
    return this.data.find((r) => r.jobId === jobId) ?? null;
  }

  async findByStatus(status: ApplicationStatus): Promise<ApplicationRecord[]> {
    await this.ensureLoaded();
    return this.data.filter((r) => r.status === status);
  }

  async exists(jobId: string): Promise<boolean> {
    await this.ensureLoaded();
    return this.data.some((r) => r.jobId === jobId);
  }

  async getAll(): Promise<ApplicationRecord[]> {
    await this.ensureLoaded();
    return [...this.data];
  }

  async findById(id: string): Promise<ApplicationRecord | null> {
    await this.ensureLoaded();
    return this.data.find((r) => r.id === id) ?? null;
  }
}
