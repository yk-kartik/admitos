import type { ProfileRepository, StudentProfileRepository } from "../repositories/contracts.ts";
import { createProfileAccessService } from "./profile-access.ts";
import { readJsonBody } from "./request-validation.ts";
import type { StudentProfile } from "../types/domain.ts";

type IdentityResult =
  | { status: "unavailable" }
  | { status: "unauthenticated" }
  | { status: "authenticated"; user: { id: string; email: string; name: string } };

type ApiRepositories =
  | { dataSource: "DATABASE"; profileRepository: StudentProfileRepository }
  | { dataSource: "MOCK"; profileRepository: ProfileRepository };

type Dependencies = {
  authenticate: (headers: Headers) => Promise<IdentityResult>;
  getRepositories: () => Promise<ApiRepositories>;
  awardReferralCompletion?: (userId: string, email: string, profile: StudentProfile) => Promise<void>;
};

function errorResponse(code: string, message: string, status: number): Response {
  return Response.json({ error: { code, message } }, { status });
}

function successResponse(data: unknown, dataSource: "DATABASE", resourceStatus?: "ready" | "empty"): Response {
  return Response.json({ data, dataSource, ...(resourceStatus ? { resourceStatus } : {}) });
}

export function createProfileApiHandlers(dependencies: Dependencies) {
  return {
    async GET(request: Request, resolvedIdentity?: Awaited<ReturnType<typeof dependencies.authenticate>>): Promise<Response> {
      const identity = resolvedIdentity ?? await dependencies.authenticate(request.headers);
      if (identity.status === "unavailable") return errorResponse("AUTH_UNAVAILABLE", "Persistent authentication is not configured.", 503);
      if (identity.status === "unauthenticated") return errorResponse("UNAUTHENTICATED", "Sign in to access your profile.", 401);

      try {
        const repositories = await dependencies.getRepositories();
        if (repositories.dataSource !== "DATABASE") return errorResponse("PROFILE_UNAVAILABLE", "Persistent profile storage is not configured.", 503);
        const profile = await createProfileAccessService(repositories.profileRepository).get(identity.user.id, identity.user.email);
        return successResponse(profile, repositories.dataSource, profile.id ? "ready" : "empty");
      } catch {
        return errorResponse("PROFILE_UNAVAILABLE", "Profile data is temporarily unavailable.", 503);
      }
    },

    async PUT(request: Request, resolvedIdentity?: Awaited<ReturnType<typeof dependencies.authenticate>>): Promise<Response> {
      const identity = resolvedIdentity ?? await dependencies.authenticate(request.headers);
      if (identity.status === "unavailable") return errorResponse("AUTH_UNAVAILABLE", "Persistent authentication is not configured.", 503);
      if (identity.status === "unauthenticated") return errorResponse("UNAUTHENTICATED", "Sign in to update your profile.", 401);

      const body = await readJsonBody(request, 256 * 1024);
      if (body.status === "too-large") return errorResponse("PAYLOAD_TOO_LARGE", "The profile payload is too large.", 413);
      if (body.status === "invalid") {
        return errorResponse("INVALID_PROFILE", "The profile update must be valid JSON.", 400);
      }

      try {
        const repositories = await dependencies.getRepositories();
        if (repositories.dataSource !== "DATABASE") return errorResponse("PROFILE_UNAVAILABLE", "Persistent profile storage is not configured.", 503);
        const result = await createProfileAccessService(repositories.profileRepository).update(identity.user.id, identity.user.email, body.value);
        if (result.status === "invalid") {
          return Response.json({ error: { code: "INVALID_PROFILE", message: "Review the highlighted profile fields.", fields: result.fields } }, { status: 400 });
        }
        try {
          await dependencies.awardReferralCompletion?.(identity.user.id, identity.user.email, result.profile);
        } catch (error) {
          console.error("Referral qualification could not be processed after profile save.", error instanceof Error ? error.message : "unknown");
        }
        return successResponse(result.profile, repositories.dataSource, "ready");
      } catch {
        return errorResponse("PROFILE_UNAVAILABLE", "Profile data could not be saved.", 503);
      }
    },
  };
}