import type { ApplicationCopilotDraftState, ApplicationDocumentDraft, ApplicationFieldDraft, ApplicationRequirementDraft, ApplicationWrittenAnswerDraft } from "../types/ai.ts";
const categories = new Set(["identity","contact","academics","program","language","activities","documents","writtenResponses"]);
const fieldStatuses = new Set(["AUTO_MAPPED","USER_ENTERED","AI_DRAFT","MISSING","NEEDS_REVIEW","INVALID","MAPPED","STUDENT_PROVIDED"]);
const validationStates = new Set(["NOT_VALIDATED","VALID","INVALID","NEEDS_REVIEW"]);
const reviewStates = new Set(["NOT_REVIEWED","REVIEW_REQUIRED","REVIEWED"]);
const docStatuses = new Set(["REQUIRED","OPTIONAL","MISSING","CONFIRMED","NEEDS_REVIEW","NOT_ESTABLISHED"]);
const reqStatuses = new Set(["REQUIRED","OPTIONAL","NEEDS_REVIEW","NOT_ESTABLISHED"]);
const topics = new Set(["admission_requirement","english_language_requirement","application_deadline","scholarship_eligibility","program_availability","required_documents","international_applicant_requirement"]);
const decisions = new Set(["satisfied","not_satisfied","unknown"]);
const evidenceStatuses = new Set(["VERIFIED","UNKNOWN","NEEDS_REVIEW","STALE","CONFLICTING"]);
function obj(value: unknown): Record<string, unknown> | null { return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null; }
function str(value: unknown, max=1000): value is string { return typeof value === "string" && value.length <= max; }
function nullable(value: unknown, max=1000): boolean { return value === null || str(value,max); }
function provenance(value: unknown): boolean {
 if (value === null) return true;
 const p=obj(value);
 return Boolean(p && str(p.sourceId,256) && str(p.sourceTitle,500) && str(p.sourceType,80) && nullable(p.sourceUrl,2048) && nullable(p.academicYear,64) && nullable(p.lastVerified,64) && nullable(p.evidenceReference,500) && nullable(p.notes,2000));
}
function isField(value: unknown): value is ApplicationFieldDraft {
 const p=obj(value);
 return Boolean(p && str(p.id,128) && str(p.label,300) && categories.has(String(p.category)) && typeof p.required==="boolean" && nullable(p.value,20000) && fieldStatuses.has(String(p.status)) && nullable(p.mappedFrom,500) && provenance(p.provenance) && validationStates.has(String(p.validationState)) && reviewStates.has(String(p.reviewState)) && (p.reviewReason===undefined || nullable(p.reviewReason,1000)));
}
function isDocument(value: unknown): value is ApplicationDocumentDraft {
 const p=obj(value);
 return Boolean(p && str(p.id,128) && str(p.label,300) && typeof p.required==="boolean" && typeof p.prepared==="boolean" && docStatuses.has(String(p.status)) && (p.requirementStatus===undefined || reqStatuses.has(String(p.requirementStatus))) && provenance(p.provenance) && (p.reviewReason===undefined || nullable(p.reviewReason,1000)));
}
function isRequirement(value: unknown): value is ApplicationRequirementDraft {
 const p=obj(value);
 return Boolean(p && str(p.id,128) && topics.has(String(p.topic)) && str(p.label,300) && str(p.description,5000) && nullable(p.fieldId,128) && (p.category===null || categories.has(String(p.category))) && (p.required===null || typeof p.required==="boolean") && decisions.has(String(p.decision)) && evidenceStatuses.has(String(p.evidenceStatus)) && provenance(p.provenance));
}
function isAnswer(value: unknown): value is ApplicationWrittenAnswerDraft {
 const p=obj(value);
 return Boolean(p && str(p.id,128) && str(p.label,300) && p.category==="writtenResponses" && str(p.prompt,5000) && str(p.value,20000) && ["AI_DRAFT","USER_ENTERED"].includes(String(p.status)) && ["REVIEW_REQUIRED","REVIEWED"].includes(String(p.reviewState)) && p.reviewLabel==="AI DRAFT — REVIEW REQUIRED" && Array.isArray(p.provenance) && p.provenance.length<=50 && p.provenance.every(provenance));
}
function validArray(value: unknown, validate: (item: unknown)=>boolean): boolean { return Array.isArray(value) && value.length<=200 && value.every(validate); }
export function validateApplicationCopilotDraftState(input: unknown): ApplicationCopilotDraftState | null {
 const p=obj(input);
 if (!p) return null;
 const keys=["fields","documents","requirements","writtenAnswers","readinessState","humanReviewed"];
 if (Object.keys(p).some(k=>!keys.includes(k)) || keys.some(k=>!(k in p))) return null;
 if (!validArray(p.fields,isField) || !validArray(p.documents,isDocument) || !validArray(p.requirements,isRequirement) || !validArray(p.writtenAnswers,isAnswer)) return null;
 if (!["DRAFT","INCOMPLETE","NEEDS_REVIEW","READY_FOR_SUBMISSION"].includes(String(p.readinessState)) || typeof p.humanReviewed!=="boolean") return null;
 for (const items of [p.fields,p.documents,p.requirements,p.writtenAnswers] as unknown[][]) {
  const ids=new Set<string>();
  for (const item of items) { const id=(item as Record<string,unknown>).id as string; if(ids.has(id)) return null; ids.add(id); }
 }
 return p as unknown as ApplicationCopilotDraftState;
}
