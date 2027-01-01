import { getAuthenticatedIdentity } from "@/lib/auth";
import { getApiRepositories } from "@/services/api-repositories";
import { assessApplication } from "@/services/admissions-ai";
import { createAuthenticatedCopilotService } from "@/services/authenticated-copilot";
import { enforceRateLimit, rateLimitResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const ALLOWED_FIELD_IDS = new Set([
  "fullName", "dateOfBirth", "citizenship", "email", "phone", "address",
  "academicQualifications", "school", "graduationYear", "program",
  "languageQualifications", "activities",
]);

function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const identity = await getAuthenticatedIdentity(request.headers);
  if (identity.status === "unavailable") return json({ error: "Authentication is unavailable." }, 503);
  if (identity.status !== "authenticated") return json({ error: "Sign in to prepare a university portal handoff." }, 401);
  const limit = await enforceRateLimit({ policy: "ai", request, userId: identity.user.id });
  if (!limit.allowed) return rateLimitResponse(limit);

  const { id } = await context.params;
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(id)) return json({ error: "A valid application id is required." }, 400);

  try {
    const repositories = await getApiRepositories();
    if (repositories.dataSource !== "DATABASE") return json({ error: "Portal handoff requires a saved application and connected database." }, 503);

    const result = await createAuthenticatedCopilotService({
      profileRepository: repositories.profileRepository,
      applicationRepository: repositories.applicationRepository,
      universityRepository: repositories.universityRepository,
      evidenceRepository: repositories.evidenceRepository,
      assess: assessApplication,
    }).getAssessment(identity.user.id, id);

    if (result.status === "profile-not-found" || result.status === "application-not-found") return json({ error: "Application was not found for this account." }, 404);
    if (result.status === "university-not-found") return json({ error: "The university record for this application is unavailable." }, 404);

    const portal = result.input.university.officialSources.find((source) =>
      source.sourceType === "application-portal"
      && source.verificationStatus === "verified"
      && Boolean(source.sourceUrl),
    );
    if (!portal?.sourceUrl) return json({ error: "A verified official application portal is not available for this university." }, 409);

    let portalUrl: URL;
    try {
      portalUrl = new URL(portal.sourceUrl);
    } catch {
      return json({ error: "The saved application portal URL is invalid." }, 409);
    }
    if (portalUrl.protocol !== "https:") return json({ error: "Only secure HTTPS university portals can be opened." }, 409);

    const fields = result.assessment.fields
      .filter((field) => ALLOWED_FIELD_IDS.has(field.id) && typeof field.value === "string" && field.value.trim())
      .map((field) => ({
        id: field.id,
        label: field.label,
        value: field.value,
        source: field.provenance?.sourceTitle ?? "Student-entered draft",
        reviewRequired: field.reviewState !== "REVIEWED" && field.status !== "AUTO_MAPPED",
      }));

    return json({
      data: {
        applicationId: id,
        university: result.input.university.name,
        program: result.input.application.program,
        portal: { url: portalUrl.toString(), host: portalUrl.hostname, title: portal.sourceTitle },
        fields,
        instructions: [
          "Review each value before copying it into the university portal.",
          "AdmitOS never receives or stores the university portal password, OTP, or payment details.",
          "The university portal controls its own validation, declarations, fees, and final submission.",
          "Do not submit until you have reviewed every field and document on the university website.",
        ],
        submissionMode: "student-confirmed-manual-handoff",
      },
    });
  } catch {
    return json({ error: "The university portal handoff could not be prepared." }, 503);
  }
}
