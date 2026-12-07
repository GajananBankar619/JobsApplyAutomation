// ABOUTME: Type definitions for structured resume data used in tailoring.
// ABOUTME: Defines the shape of resume content with skill-tagged bullet points.

export interface ResumeHeader {
  name: string;
  phone: string;
  email: string;
  linkedin: string;
}

export interface BulletPoint {
  text: string;
  relatedSkills: string[];
  priority: number;
}

export interface ExperienceEntry {
  company: string;
  location: string;
  title: string;
  dateRange: string;
  bullets: BulletPoint[];
}

export interface ProjectEntry {
  name: string;
  dateRange: string;
  bullets: BulletPoint[];
}

export interface EducationEntry {
  degree: string;
  institution: string;
  dateRange: string;
}

export interface ResumeData {
  header: ResumeHeader;
  summary: string;
  skills: { category: string; items: string }[];
  certifications: string[];
  experience: ExperienceEntry[];
  projects: ProjectEntry[];
  education: EducationEntry[];
}
