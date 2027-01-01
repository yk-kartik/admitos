import type { ApplicationCopilotAssessment, ApplicationCopilotDraftState, ApplicationCopilotInput } from "../types/ai.ts";
import { hydrateApplicationCopilotAssessment } from "./application-copilot.ts";
import { validateApplicationCopilotDraftState } from "./copilot-draft-validation.ts";
import type {
  PersistentApplicationRepository,
  EvidenceRepository,
  StudentProfileRepository,
  UniversityRepository,
} from "../repositories/contracts.ts";

type Dependencies = {
  profileRepository: StudentProfileRepository;
  applicationRepository: PersistentApplicationRepository;
  universityRepository: UniversityRepository;
  evidenceRepository?: EvidenceRepository;
  assess: (input: ApplicationCopilotInput, evidenceRepository?: EvidenceRepository) => Promise<ApplicationCopilotAssessment>;
};

const readDraftState = validateApplicationCopilotDraftState;

export function createAuthenticatedCopilotService(dependencies: Dependencies) {
  return {
    async getAssessment(userId: string, requestedApplicationId: string): Promise<
      | { status: "profile-not-found" }
      | { status: "application-not-found" }
      | { status: "university-not-found" }
      | { status: "ready"; input: ApplicationCopilotInput; assessment: ApplicationCopilotAssessment }
    > {
      const profile = await dependencies.profileRepository.getForUser(userId);
      if (!profile?.id) return { status: "profile-not-found" };

      const applications = await dependencies.applicationRepository.listForProfile(profile.id);
      const application = applications.find((item) => item.id === requestedApplicationId);
      if (!application) return { status: "application-not-found" };

      const university = await dependencies.universityRepository.getBySlug(application.universitySlug);
      if (!university) return { status: "university-not-found" };

      const input = { profile, application, university };
      const assessment = await dependencies.assess(input, dependencies.evidenceRepository);
      const draft = await dependencies.applicationRepository.getCopilotDraft(profile.id, requestedApplicationId);
      return { status: "ready", input, assessment: hydrateApplicationCopilotAssessment(assessment, draft) };
    },

    async saveDraft(userId: string, requestedApplicationId: string, input: unknown) {
      const profile = await dependencies.profileRepository.getForUser(userId);
      if (!profile?.id) return { status: "profile-not-found" as const };
      const applications = await dependencies.applicationRepository.listForProfile(profile.id);
      if (!applications.some((application) => application.id === requestedApplicationId)) return { status: "application-not-found" as const };
      const draft = readDraftState(input);
      if (!draft) return { status: "invalid" as const };
      const saved = await dependencies.applicationRepository.saveCopilotDraft(profile.id, requestedApplicationId, draft);
      return saved ? { status: "saved" as const } : { status: "application-not-found" as const };
    },
  };
}