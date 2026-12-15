import type {
  AdmissionsQuestionRequest,
  AdmissionsQuestionResponse,
  AdmissionsAIOrchestrator,
  ApplicationCopilotAssessment,
  ApplicationCopilotInput,
  ApplicationDecision,
  ApplicationDocumentDraft,
  DecisionOutcome,
  DecisionRequest,
  DecisionResponse,
  ApplicationFieldDraft,
  ApplicationWrittenAnswerDraft,
  EvidenceRetriever,
  GenerativeModel,
  GenerationRequest,
  GenerationResponse,
  DecisionEngine,
} from "../types/ai.ts";
import { mockUniversityRepository } from "../repositories/mock.ts";
import type { EvidenceRepository } from "../repositories/contracts.ts";
import { createRepositoryEvidenceRetriever, identifyEvidenceTopics } from "./evidence-retriever.ts";
import { createGeminiGenerativeModel } from "./gemini-provider.ts";
import { createGeminiJevDecisionEngine } from "./gemini-jev.ts";
import {
  createMockJevDecisionResponse,
  collectApplicationAnswerFacts,
  createApplicationWrittenAnswerDraft,
  createApplicationSchema,
  evaluateApplicationJevDecision,
  evaluateApplicationReadiness,
  mapEvidencePackToApplicationRequirements,
  mapVerifiedEvidenceToApplicationDocuments,
  mapProfileToApplicationFields,
  validateApplicationFieldDrafts,
  validateApplicationFields,
} from "./application-copilot.ts";

export function createAdmissionsAIOrchestrator(providers: {
  evidenceRetriever: EvidenceRetriever;
  decisionEngine: DecisionEngine;
  generativeModel: GenerativeModel;
}): AdmissionsAIOrchestrator {
  async function evaluateRequest<TInput>(
    request: DecisionRequest<TInput>,
  ): Promise<DecisionResponse<DecisionOutcome>> {
    const evidencePack = request.evidenceQuery
      ? await providers.evidenceRetriever.retrievePack(request.evidenceQuery)
      : request.evidencePack;
    const evidence = evidencePack?.evidence ?? await providers.evidenceRetriever.retrieve(request);
    const response = await providers.decisionEngine.evaluate({ ...request, evidence, evidencePack });

    if (!evidencePack) return { ...response, evidence };
    if (evidencePack.status === "READY" && evidencePack.authoritative) {
      return { ...response, evidence, evidencePack };
    }

    const reason = evidencePack.reasons.join(" ") || "Current verified evidence is unavailable.";
    const decision = evidencePack.status === "UNKNOWN" ? "UNKNOWN" : "NEEDS_REVIEW";
    if (response.result.decision === "NOT_READY") {
      return {
        ...response,
        result: {
          ...response.result,
          reasons: [...response.result.reasons, reason],
          missingInformation: [...response.result.missingInformation, "Current authoritative requirement evidence"],
        },
        reviewReasons: [...response.reviewReasons, reason],
        evidence,
        evidencePack,
      };
    }
    return {
      ...response,
      status: "NEEDS_HUMAN_REVIEW",
      result: {
        ...response.result,
        decision,
        confidence: {
          score: 0,
          level: "low",
          rationale: "The evidence pack is not authoritative for this question.",
        },
        probability: null,
        reasons: [reason],
        missingInformation: ["Current verified evidence for the requested question and academic year"],
      },
      reviewReasons: [reason],
      evidence,
      evidencePack,
    };
  }

  return {
    evaluate: evaluateRequest,
    generate(request: GenerationRequest): Promise<GenerationResponse> {
      return providers.generativeModel.generate(request);
    },
    async answerQuestion(request: AdmissionsQuestionRequest): Promise<AdmissionsQuestionResponse> {
      const query = {
        universitySlug: request.universitySlug,
        topics: request.topic ? [request.topic] : identifyEvidenceTopics(request.question),
        academicYear: request.academicYear,
        questionText: request.question,
        programId: request.programId,
        applicantType: request.applicantType,
      };
      const decision = await evaluateRequest({
        requestId: crypto.randomUUID(),
        question: {
          id: "admissions-question",
          domain: "requirement_classification",
          type: "choice",
          prompt: request.question,
          choices: ["satisfied", "not_satisfied", "unknown"],
        },
        input: { question: request.question },
        evidenceQuery: query,
        evidence: [],
        requestedAt: new Date().toISOString(),
      });
      const evidencePack = decision.evidencePack!;
      const answer = evidencePack.authoritative
        ? evidencePack.evidence.map((item) => item.evidenceSnippet).join("\n")
        : evidencePack.status === "UNKNOWN"
          ? "This information is not established by the available evidence for the requested academic year."
          : "The available evidence is not verified and current for the requested academic year, so human review is required.";

      let explanation: string | null = null;
      if (request.explainWithLanguage && evidencePack.authoritative) {
        const generation = await providers.generativeModel.generate({
          task: "natural_language_explanation",
          prompt: "Explain only the supplied evidence. Do not infer eligibility, add facts, or change any dates, amounts, or requirements.",
          context: {
            question: request.question,
            academicYear: request.academicYear,
            evidence: evidencePack.evidence,
            status: evidencePack.status,
          },
        });
        explanation = generation.text;
      }

      return { question: request.question, answer, decision, evidencePack, explanation };
    },
  };
}

export const mockEvidenceRetriever: EvidenceRetriever = {
  ...createRepositoryEvidenceRetriever(mockUniversityRepository),
};

export const mockJevDecisionEngine: DecisionEngine = {
  async evaluate<TInput>(
    request: DecisionRequest<TInput>,
  ): Promise<DecisionResponse<DecisionOutcome>> {
    const response = createMockJevDecisionResponse(request);
    if (request.question.domain !== "application_readiness") return response;

    const input = request.input as { fields?: ApplicationFieldDraft[] };
    const fields = input.fields ?? [];
    const documents = mapVerifiedEvidenceToApplicationDocuments(request.evidence);
    const evaluation = evaluateApplicationJevDecision({
      fields,
      documents,
      evidence: request.evidence,
      evidencePack: request.evidencePack,
    });
    const requiresReview = evaluation.decision !== "READY";
    return {
      ...response,
      status: requiresReview ? "NEEDS_HUMAN_REVIEW" : "DECIDED",
      result: {
        ...response.result,
        decision: evaluation.decision,
        confidence: {
          score: evaluation.decision === "READY" ? 1 : 0.2,
          level: evaluation.decision === "READY" ? "high" : "low",
          rationale: "Local deterministic JEV adapter; no external decision service is connected.",
        },
        probability: null,
        reasons: [evaluation.reason],
        missingInformation: evaluation.missingInformation,
      },
      reviewReasons: requiresReview ? [evaluation.reason] : [],
    };
  },
};

export const mockGenerativeModel: GenerativeModel = {
  async generate(request: GenerationRequest): Promise<GenerationResponse> {
    const allowedFacts = request.context.allowedFacts;
    if (Array.isArray(allowedFacts) && allowedFacts.every((fact) => typeof fact === "string")) {
      return {
        text: allowedFacts.map((fact) => fact.trim()).filter(Boolean).join(" "),
        generatedAt: new Date().toISOString(),
        modelLabel: "MOCK · FACT-BOUND DRAFT",
      };
    }
    return {
      text: "Language generation is not connected. No application text was generated; add only information you can verify and review it before use.",
      generatedAt: new Date().toISOString(),
      modelLabel: "MOCK · NOT CONNECTED",
    };
  },
};

const mockOrchestrator = createAdmissionsAIOrchestrator({
  evidenceRetriever: mockEvidenceRetriever,
  decisionEngine: mockJevDecisionEngine,
  generativeModel: mockGenerativeModel,
});

function toApplicationDecision(value: DecisionOutcome): ApplicationDecision {
  switch (value) {
    case "ELIGIBLE":
    case "NOT_ELIGIBLE":
    case "NEEDS_REVIEW":
    case "READY":
    case "NOT_READY":
    case "UNKNOWN":
      return value;
    default:
      return "NEEDS_REVIEW";
  }
}

export async function assessApplication(
  input: ApplicationCopilotInput,
  evidenceRepository?: EvidenceRepository,
): Promise<ApplicationCopilotAssessment> {
  const fields = validateApplicationFieldDrafts(mapProfileToApplicationFields(input.profile));
  const matchingProgram = input.university.programs.find((program) =>
    program.id === input.application.program || program.name === input.application.program,
  );
  const intakeYear = input.application.intake.match(/\b\d{4}\b/)?.[0] ?? null;
  const request: DecisionRequest<{ applicationId: string; fields: ApplicationFieldDraft[] }> = {
    requestId: input.application.id,
    question: {
      id: "application-readiness",
      domain: "application_readiness",
      type: "choice",
      prompt: "Can this application proceed to final human review based on available evidence?",
      choices: ["READY", "NOT_READY", "NEEDS_REVIEW", "UNKNOWN"],
    },
    evidenceQuery: {
      universitySlug: input.university.slug,
      topics: [
        "admission_requirement",
        "english_language_requirement",
        "required_documents",
        "international_applicant_requirement",
      ],
      academicYear: input.application.source.academicYear ?? intakeYear,
      programId: matchingProgram?.id ?? null,
    },
    input: { applicationId: input.application.id, fields },
    evidence: [],
    requestedAt: new Date().toISOString(),
  };
  const orchestrator = evidenceRepository
    ? createAdmissionsAIOrchestrator({
        evidenceRetriever: createRepositoryEvidenceRetriever({
          list: async () => [input.university],
          getBySlug: async (slug) => slug === input.university.slug ? input.university : null,
        }, {
          evidenceRepository,
        }),
        decisionEngine: createGeminiJevDecisionEngine(createGeminiGenerativeModel()),
        generativeModel: createGeminiGenerativeModel(),
      })
    : mockOrchestrator;
  const rawDecision = await orchestrator.evaluate(request);
  const documents: ApplicationDocumentDraft[] = mapVerifiedEvidenceToApplicationDocuments(rawDecision.evidence);
  const evidencePack = rawDecision.evidencePack!;
  const requirements = mapEvidencePackToApplicationRequirements(evidencePack);
  const applicationDecision = toApplicationDecision(rawDecision.result.decision);
  const decision: DecisionResponse<ApplicationDecision> = {
    ...rawDecision,
    result: { ...rawDecision.result, decision: applicationDecision },
  };
  const validationErrors = validateApplicationFields(fields);
  const readiness = evaluateApplicationReadiness({
    fields,
    documents,
    requirements,
    decision: decision.result.decision,
    evidence: decision.evidence,
    evidencePack,
    validationErrors,
    humanReviewed: false,
  });

  return {
    schema: createApplicationSchema({
      universitySlug: input.university.slug,
      program: input.application.program,
      fields,
      requirements,
      verifiedEvidence: evidencePack.authoritative,
    }),
    fields,
    documents,
    requirements,
    writtenAnswers: [],
    decision,
    evidencePack,
    readiness,
    validationErrors,
  };
}

export async function generateApplicationWrittenAnswer(input: {
  profile: ApplicationCopilotInput["profile"];
  prompt: string;
  evidence?: DecisionResponse["evidence"];
}): Promise<ApplicationWrittenAnswerDraft | null> {
  const userFact = input.prompt.trim();
  if (!userFact) return null;

  const facts = collectApplicationAnswerFacts(input.profile, userFact);
  const generation = await mockOrchestrator.generate({
    task: "personal_statement",
    prompt: "Arrange only the supplied facts into an editable application answer. Do not add or infer facts.",
    context: { allowedFacts: facts.map((item) => item.value) },
  });
  return createApplicationWrittenAnswerDraft({ prompt: input.prompt, facts, generatedText: generation.text });
}

export async function generateOptionalLanguagePreview(
  request: GenerationRequest,
): Promise<GenerationResponse> {
  return mockOrchestrator.generate(request);
}
