// ABOUTME: Loads and represents the user's skill profile for job matching.
// ABOUTME: Maps configuration data into a structured profile used by the scorer.

export interface UserProfile {
  name: string;
  experienceYears: number;
  primarySkills: string[];
  secondarySkills: string[];
  preferredLocations: string[];
  preferredRoles: string[];
  minSalary?: number;
}

interface UserConfig {
  name: string;
  experienceYears: number;
  primarySkills: string[];
  secondarySkills: string[];
  preferredLocations: string[];
  preferredRoles: string[];
  minSalary?: number;
}

export function loadUserProfile(config: { user: UserConfig }): UserProfile {
  return {
    name: config.user.name,
    experienceYears: config.user.experienceYears,
    primarySkills: config.user.primarySkills,
    secondarySkills: config.user.secondarySkills,
    preferredLocations: config.user.preferredLocations,
    preferredRoles: config.user.preferredRoles,
    minSalary: config.user.minSalary,
  };
}
