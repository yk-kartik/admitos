import type { DashboardData } from "../types/domain.ts";
import type {
  ApplicationRepository,
  DashboardRepository,
  PathwayRepository,
  ProfileRepository,
  ScholarshipRepository,
  UniversityRepository,
} from "./contracts.ts";
import { emptyStudentProfile } from "../data/profile.ts";
import { calculateProfileCompletion } from "../utils/profile.ts";

/**
 * Empty development adapters only. Never seed fictional universities, awards,
 * applications, deadlines or profile facts into a user's experience.
 * Production features should use the authenticated database repositories.
 */
export const mockUniversityRepository: UniversityRepository = {
  async list() { return []; },
  async getBySlug() { return null; },
};

export const mockScholarshipRepository: ScholarshipRepository = {
  async list() { return []; },
};

export const mockApplicationRepository: ApplicationRepository = {
  async list() { return []; },
};

export const mockPathwayRepository: PathwayRepository = {
  async list() { return []; },
};

export const mockProfileRepository: ProfileRepository = {
  async getCurrent() { return emptyStudentProfile; },
};

export const mockDashboardRepository: DashboardRepository = {
  async getOverview(): Promise<DashboardData> {
    return {
      metrics: [],
      upcomingTasks: [],
      applications: [],
      scholarshipPreview: {
        title: "No verified scholarship matches yet",
        category: "PROFILE REQUIRED",
        award: "—",
        note: "Connect your profile to search verified funding opportunities.",
      },
      profileName: emptyStudentProfile.preferredName,
      profileCompletion: calculateProfileCompletion(emptyStudentProfile),
    };
  },
};
