import type {
  ApplicationStatus,
  Scholarship,
  University,
  UniversityProgram,
  VerificationStatus,
} from "@/types/domain";
import type {
  ApplicationReadinessState,
  ApplicationDocumentStatus,
  ApplicationFieldCategory,
  ApplicationFieldReviewState,
  ApplicationFieldStatus,
  ApplicationFieldValidationState,
  ApplicationRequirementDraft,
} from "@/types/ai";
import type { StudentProfile } from "@/types/domain";
import {
  bigserial,
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const verificationStatusEnum = pgEnum("verification_status", [
  "verified",
  "unverified",
  "mock",
  "missing-source",
  "conflicting",
  "stale",
]);

export const sourceTypeEnum = pgEnum("source_type", [
  "official-website",
  "institutional-page",
  "official-scholarship",
  "government",
  "official-document",
  "application-portal",
  "institution-contact",
  "mock",
  "unknown",
]);

export const applicantTypeEnum = pgEnum("applicant_type", ["domestic", "international", "all"]);
export const applicationStatusEnum = pgEnum("application_status", ["Planning", "In progress", "Ready to submit", "Submitted"]);
export const applicationReadinessEnum = pgEnum("application_readiness_state", ["DRAFT", "INCOMPLETE", "NEEDS_REVIEW", "READY_FOR_SUBMISSION"]);
export const applicationFieldCategoryEnum = pgEnum("application_field_category", ["identity", "contact", "academics", "program", "language", "activities", "documents", "writtenResponses"]);
export const applicationFieldStatusEnum = pgEnum("application_field_status", ["AUTO_MAPPED", "USER_ENTERED", "AI_DRAFT", "MISSING", "NEEDS_REVIEW", "INVALID", "MAPPED", "STUDENT_PROVIDED"]);
export const applicationFieldValidationEnum = pgEnum("application_field_validation_state", ["NOT_VALIDATED", "VALID", "INVALID", "NEEDS_REVIEW"]);
export const applicationFieldReviewEnum = pgEnum("application_field_review_state", ["NOT_REVIEWED", "REVIEW_REQUIRED", "REVIEWED"]);
export const applicationDocumentStatusEnum = pgEnum("application_document_status", ["REQUIRED", "OPTIONAL", "MISSING", "CONFIRMED", "NEEDS_REVIEW", "NOT_ESTABLISHED"]);
export const applicationDocumentRequirementStatusEnum = pgEnum("application_document_requirement_status", ["REQUIRED", "OPTIONAL", "NEEDS_REVIEW", "NOT_ESTABLISHED"]);
export const requirementDecisionEnum = pgEnum("requirement_decision", ["satisfied", "not_satisfied", "unknown"]);
export const applicationRequirementEvidenceStatusEnum = pgEnum("application_requirement_evidence_status", ["VERIFIED", "UNKNOWN", "NEEDS_REVIEW", "STALE", "CONFLICTING"]);

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

export const officialSources = pgTable("official_sources", {
  sourceId: text("source_id").primaryKey(),
  sourceUrl: text("source_url"),
  sourceTitle: text("source_title").notNull(),
  sourceType: sourceTypeEnum("source_type").notNull(),
  academicYear: text("academic_year"),
  lastVerified: timestamp("last_verified", { withTimezone: true }),
  evidenceReference: text("evidence_reference"),
  verificationStatus: verificationStatusEnum("verification_status").notNull(),
  notes: text("notes"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [
  index("official_sources_verification_idx").on(table.verificationStatus),
]);

export const authUsers = pgTable("auth_user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  nationality: text("nationality"),
  preferredCurrency: text("preferred_currency"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [
  uniqueIndex("auth_user_email_idx").on(table.email),
  check("auth_user_nationality_length_check", sql`${table.nationality} IS NULL OR char_length(${table.nationality}) BETWEEN 2 AND 100`),
  check("auth_user_preferred_currency_format_check", sql`${table.preferredCurrency} IS NULL OR ${table.preferredCurrency} ~ '^[A-Z]{3}$'`),
]);

export const authSessions = pgTable("auth_session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  token: text("token").notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id").notNull().references(() => authUsers.id, { onDelete: "cascade" }),
}, (table) => [
  uniqueIndex("auth_session_token_idx").on(table.token),
  index("auth_session_user_idx").on(table.userId),
]);

export const authAccounts = pgTable("auth_account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id").notNull().references(() => authUsers.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
  scope: text("scope"),
  password: text("password"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [
  uniqueIndex("auth_account_provider_account_idx").on(table.providerId, table.accountId),
  index("auth_account_user_idx").on(table.userId),
]);

export const authVerifications = pgTable("auth_verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [index("auth_verification_identifier_idx").on(table.identifier)]);

export const universities = pgTable("universities", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull(),
  name: text("name").notNull(),
  country: text("country"),
  city: text("city"),
  website: text("website"),
  verificationStatus: verificationStatusEnum("verification_status").notNull(),
  sourceId: text("source_id").notNull().references(() => officialSources.sourceId, { onDelete: "restrict" }),
  profileData: jsonb("profile_data").$type<Pick<University, "destinationRegion" | "overview" | "studentCount" | "studyAreas" | "officialSources" | "institutionType">>().notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [
  uniqueIndex("universities_slug_idx").on(table.slug),
  index("universities_verification_idx").on(table.verificationStatus),
]);

export const universityPrograms = pgTable("university_programs", {
  id: text("id").primaryKey(),
  universityId: text("university_id").notNull().references(() => universities.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  credential: text("credential"),
  field: text("field"),
  studyMode: text("study_mode"),
  duration: text("duration"),
  availabilityStatus: text("availability_status").notNull().default("unknown"),
  metadata: jsonb("metadata").$type<Pick<UniversityProgram, "annualTuition" | "language">>().notNull(),
  verificationStatus: verificationStatusEnum("verification_status").notNull(),
  sourceId: text("source_id").notNull().references(() => officialSources.sourceId, { onDelete: "restrict" }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [index("university_programs_university_idx").on(table.universityId)]);

export const admissionRequirements = pgTable("admission_requirements", {
  id: text("id").primaryKey(),
  universityId: text("university_id").notNull().references(() => universities.id, { onDelete: "cascade" }),
  programId: text("program_id").references(() => universityPrograms.id, { onDelete: "set null" }),
  applicantType: applicantTypeEnum("applicant_type"),
  requirementType: text("requirement_type").notNull(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  isRequired: boolean("is_required"),
  academicYear: text("academic_year"),
  verificationStatus: verificationStatusEnum("verification_status").notNull(),
  sourceId: text("source_id").notNull().references(() => officialSources.sourceId, { onDelete: "restrict" }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [
  index("admission_requirements_university_idx").on(table.universityId),
  index("admission_requirements_program_idx").on(table.programId),
]);

export const applicationDeadlines = pgTable("application_deadlines", {
  id: text("id").primaryKey(),
  universityId: text("university_id").notNull().references(() => universities.id, { onDelete: "cascade" }),
  programId: text("program_id").references(() => universityPrograms.id, { onDelete: "set null" }),
  applicationCycle: text("application_cycle").notNull(),
  deadlineType: text("deadline_type").notNull(),
  label: text("label").notNull(),
  intake: text("intake").notNull(),
  deadlineValue: text("deadline_value"),
  academicYear: text("academic_year"),
  isIllustrative: boolean("is_illustrative").notNull().default(false),
  verificationStatus: verificationStatusEnum("verification_status").notNull(),
  sourceId: text("source_id").notNull().references(() => officialSources.sourceId, { onDelete: "restrict" }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [index("application_deadlines_university_idx").on(table.universityId)]);

export const scholarships = pgTable("scholarships", {
  id: text("id").primaryKey(),
  universityId: text("university_id").references(() => universities.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  summary: text("summary").notNull(),
  eligibility: jsonb("eligibility").$type<string[]>().notNull().default([]),
  amount: jsonb("amount").$type<{ currency: string | null; minimum: number | null; maximum: number | null; display: string | null }>().notNull(),
  deadline: text("deadline"),
  academicYear: text("academic_year"),
  verificationStatus: verificationStatusEnum("verification_status").notNull(),
  sourceId: text("source_id").notNull().references(() => officialSources.sourceId, { onDelete: "restrict" }),
  metadata: jsonb("metadata").$type<Pick<Scholarship, "provider" | "country" | "eligibleStudyLevels" | "eligibleNationalities" | "requiredDocuments" | "focusAreas" | "isMock">>().notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [index("scholarships_university_idx").on(table.universityId)]);

export const universityContacts = pgTable("university_contacts", {
  id: text("id").primaryKey(),
  universityId: text("university_id").notNull().references(() => universities.id, { onDelete: "cascade" }),
  department: text("department").notNull(),
  contactType: text("contact_type").notNull(),
  contactName: text("contact_name"),
  email: text("email"),
  phone: text("phone"),
  url: text("url"),
  verificationStatus: verificationStatusEnum("verification_status").notNull(),
  sourceId: text("source_id").notNull().references(() => officialSources.sourceId, { onDelete: "restrict" }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [index("university_contacts_university_idx").on(table.universityId)]);

export const evidenceRecords = pgTable("evidence_records", {
  id: text("id").primaryKey(),
  sourceId: text("source_id").notNull().references(() => officialSources.sourceId, { onDelete: "restrict" }),
  universityId: text("university_id").references(() => universities.id, { onDelete: "cascade" }),
  programId: text("program_id").references(() => universityPrograms.id, { onDelete: "set null" }),
  topic: text("topic").notNull(),
  academicYear: text("academic_year"),
  evidenceSnippet: text("evidence_snippet").notNull(),
  evidenceReference: text("evidence_reference"),
  isRequired: boolean("is_required"),
  verificationStatus: verificationStatusEnum("verification_status").notNull(),
  notes: text("notes"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [
  index("evidence_records_source_idx").on(table.sourceId),
  index("evidence_records_university_topic_idx").on(table.universityId, table.topic),
]);

export const studentProfiles = pgTable("student_profiles", {
  id: text("id").primaryKey(),
  userId: text("user_id").references(() => authUsers.id, { onDelete: "cascade" }),
  profileData: jsonb("profile_data").$type<StudentProfile>().notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [uniqueIndex("student_profiles_user_idx").on(table.userId)]);

export const applications = pgTable("applications", {
  id: text("id").primaryKey(),
  studentProfileId: text("student_profile_id").notNull().references(() => studentProfiles.id, { onDelete: "cascade" }),
  universityId: text("university_id").notNull().references(() => universities.id, { onDelete: "restrict" }),
  programId: text("program_id").references(() => universityPrograms.id, { onDelete: "set null" }),
  programName: text("program_name").notNull(),
  intake: text("intake").notNull(),
  status: applicationStatusEnum("status").notNull(),
  readinessState: applicationReadinessEnum("readiness_state").notNull().default("DRAFT"),
  humanReviewed: boolean("human_reviewed").notNull().default(false),
  deadline: text("deadline"),
  tasks: jsonb("tasks").$type<{ label: string; complete: boolean }[]>().notNull().default([]),
  sourceId: text("source_id").notNull().references(() => officialSources.sourceId, { onDelete: "restrict" }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [
  index("applications_profile_idx").on(table.studentProfileId),
  index("applications_university_idx").on(table.universityId),
]);

export const applicationFields = pgTable("application_fields", {
  applicationId: text("application_id").notNull().references(() => applications.id, { onDelete: "cascade" }),
  fieldId: text("field_id").notNull(),
  category: applicationFieldCategoryEnum("category").notNull(),
  label: text("label").notNull(),
  required: boolean("required").notNull().default(false),
  value: text("value"),
  status: applicationFieldStatusEnum("status").notNull(),
  provenance: jsonb("provenance").$type<Record<string, unknown> | null>(),
  validationState: applicationFieldValidationEnum("validation_state").notNull(),
  reviewState: applicationFieldReviewEnum("review_state").notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [
  primaryKey({ columns: [table.applicationId, table.fieldId] }),
  check("application_fields_no_secrets_check", sql`${table.fieldId} !~* '(password|passwd|otp|2fa|token|credential|payment)' and ${table.label} !~* '(password|passwd|otp|2fa|token|credential|payment)'`),
  index("application_fields_status_idx").on(table.status),
]);

export const applicationDocuments = pgTable("application_documents", {
  applicationId: text("application_id").notNull().references(() => applications.id, { onDelete: "cascade" }),
  documentId: text("document_id").notNull(),
  label: text("label").notNull(),
  required: boolean("required").notNull(),
  prepared: boolean("prepared").notNull().default(false),
  status: applicationDocumentStatusEnum("status").notNull(),
  requirementStatus: applicationDocumentRequirementStatusEnum("requirement_status").notNull(),
  provenance: jsonb("provenance").$type<Record<string, unknown> | null>(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [primaryKey({ columns: [table.applicationId, table.documentId] })]);

export const applicationRequirementMappings = pgTable("application_requirement_mappings", {
  applicationId: text("application_id").notNull().references(() => applications.id, { onDelete: "cascade" }),
  mappingId: text("mapping_id").notNull(),
  topic: text("topic").notNull(),
  label: text("label").notNull(),
  description: text("description").notNull(),
  fieldId: text("field_id"),
  category: applicationFieldCategoryEnum("category"),
  required: boolean("required"),
  decision: requirementDecisionEnum("decision").notNull(),
  evidenceStatus: applicationRequirementEvidenceStatusEnum("evidence_status").notNull(),
  provenance: jsonb("provenance").$type<ApplicationRequirementDraft["provenance"]>(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [
  primaryKey({ columns: [table.applicationId, table.mappingId] }),
  index("application_requirement_mappings_decision_idx").on(table.decision),
]);

export const applicationWrittenAnswers = pgTable("application_written_answers", {
  applicationId: text("application_id").notNull().references(() => applications.id, { onDelete: "cascade" }),
  answerId: text("answer_id").notNull(),
  label: text("label").notNull(),
  prompt: text("prompt").notNull(),
  value: text("value").notNull(),
  status: applicationFieldStatusEnum("status").notNull(),
  reviewState: applicationFieldReviewEnum("review_state").notNull(),
  provenance: jsonb("provenance").$type<Record<string, unknown>[]>(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [primaryKey({ columns: [table.applicationId, table.answerId] })]);

export type PersistedVerificationStatus = typeof verificationStatusEnum.enumValues[number] & VerificationStatus;
export type PersistedApplicationStatus = typeof applicationStatusEnum.enumValues[number] & ApplicationStatus;
export type PersistedReadinessState = typeof applicationReadinessEnum.enumValues[number] & ApplicationReadinessState;
export type PersistedFieldCategory = typeof applicationFieldCategoryEnum.enumValues[number] & ApplicationFieldCategory;
export type PersistedFieldStatus = typeof applicationFieldStatusEnum.enumValues[number] & ApplicationFieldStatus;
export type PersistedFieldValidationState = typeof applicationFieldValidationEnum.enumValues[number] & ApplicationFieldValidationState;
export type PersistedFieldReviewState = typeof applicationFieldReviewEnum.enumValues[number] & ApplicationFieldReviewState;
export type PersistedDocumentStatus = typeof applicationDocumentStatusEnum.enumValues[number] & ApplicationDocumentStatus;


export const mailAccounts = pgTable("mail_accounts", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => authUsers.id, { onDelete: "cascade" }),
  provider: text("provider").notNull().default("google"),
  email: text("email").notNull(),
  accessTokenCiphertext: text("access_token_ciphertext").notNull(),
  refreshTokenCiphertext: text("refresh_token_ciphertext"),
  tokenExpiresAt: timestamp("token_expires_at", { withTimezone: true }),
  scope: text("scope").notNull(),
  status: text("status").notNull().default("connected"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [
  uniqueIndex("mail_accounts_user_provider_email_idx").on(table.userId, table.provider, table.email),
  index("mail_accounts_user_idx").on(table.userId),
  check("mail_accounts_provider_check", sql`${table.provider} IN ('google')`),
  check("mail_accounts_status_check", sql`${table.status} IN ('connected','reauth_required','disconnected')`),
]);

export const mailThreads = pgTable("mail_threads", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull().references(() => mailAccounts.id, { onDelete: "cascade" }),
  providerThreadId: text("provider_thread_id").notNull(),
  subject: text("subject").notNull().default("(no subject)"),
  snippet: text("snippet").notNull().default(""),
  participants: jsonb("participants").$type<string[]>().notNull().default([]),
  lastMessageAt: timestamp("last_message_at", { withTimezone: true }),
  category: text("category").notNull().default("unclassified"),
  isRead: boolean("is_read").notNull().default(false),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [
  uniqueIndex("mail_threads_account_provider_id_idx").on(table.accountId, table.providerThreadId),
  index("mail_threads_account_last_message_idx").on(table.accountId, table.lastMessageAt),
]);

export const mailMessages = pgTable("mail_messages", {
  id: text("id").primaryKey(),
  threadId: text("thread_id").notNull().references(() => mailThreads.id, { onDelete: "cascade" }),
  providerMessageId: text("provider_message_id").notNull(),
  direction: text("direction").notNull(),
  fromAddress: text("from_address").notNull().default(""),
  toAddresses: jsonb("to_addresses").$type<string[]>().notNull().default([]),
  subject: text("subject").notNull().default(""),
  bodyText: text("body_ciphertext").notNull().default(""),
  receivedAt: timestamp("received_at", { withTimezone: true }),
  createdAt: createdAt(),
}, (table) => [
  uniqueIndex("mail_messages_thread_provider_id_idx").on(table.threadId, table.providerMessageId),
  check("mail_messages_direction_check", sql`${table.direction} IN ('inbound','outbound')`),
]);

export const mailDrafts = pgTable("mail_drafts", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => authUsers.id, { onDelete: "cascade" }),
  threadId: text("thread_id").notNull().references(() => mailThreads.id, { onDelete: "cascade" }),
  subject: text("subject").notNull().default(""),
  bodyText: text("body_ciphertext").notNull(),
  status: text("status").notNull().default("draft"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [
  index("mail_drafts_user_idx").on(table.userId),
  check("mail_drafts_status_check", sql`${table.status} IN ('draft','sent','discarded')`),
]);

export const mailAgentConversations = pgTable("mail_agent_conversations", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => authUsers.id, { onDelete: "cascade" }),
  title: text("title").notNull().default("New automation"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [
  index("mail_agent_conversations_user_updated_idx").on(table.userId, table.updatedAt),
]);

export const mailAgentMessages = pgTable("mail_agent_messages", {
  id: text("id").primaryKey(),
  conversationId: text("conversation_id").notNull().references(() => mailAgentConversations.id, { onDelete: "cascade" }),
  role: text("role").notNull(),
  contentCiphertext: text("content_ciphertext").notNull(),
  citations: jsonb("citations").$type<{ title: string; url: string }[]>().notNull().default([]),
  createdAt: createdAt(),
}, (table) => [
  index("mail_agent_messages_conversation_created_idx").on(table.conversationId, table.createdAt),
  check("mail_agent_messages_role_check", sql`${table.role} IN ('user','assistant')`),
]);

export const mailAgentTokenUsageEvents = pgTable("mail_agent_token_usage_events", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => authUsers.id, { onDelete: "cascade" }),
  conversationId: text("conversation_id").references(() => mailAgentConversations.id, { onDelete: "set null" }),
  inputTokens: integer("input_tokens").notNull().default(0),
  outputTokens: integer("output_tokens").notNull().default(0),
  estimated: boolean("estimated").notNull().default(false),
  model: text("model").notNull(),
  createdAt: createdAt(),
}, (table) => [
  index("mail_agent_token_usage_events_user_created_idx").on(table.userId, table.createdAt.desc()),
  check("mail_agent_token_usage_events_input_check", sql`${table.inputTokens} >= 0`),
  check("mail_agent_token_usage_events_output_check", sql`${table.outputTokens} >= 0`),
]);
export const mailCampaigns = pgTable("mail_campaigns", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => authUsers.id, { onDelete: "cascade" }),
  conversationId: text("conversation_id").references(() => mailAgentConversations.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  objective: text("objective").notNull(),
  status: text("status").notNull().default("draft"),
  previewChoice: text("preview_choice"),
  senderAccountId: text("sender_account_id").references(() => mailAccounts.id, { onDelete: "set null" }),
  followupsEnabled: boolean("followups_enabled").notNull().default(false),
  followupSettings: jsonb("followup_settings").$type<{ intervalsDays: number[]; maxAttempts: number }>(),
  settings: jsonb("settings").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [
  index("mail_campaigns_user_created_idx").on(table.userId, table.createdAt),
  index("mail_campaigns_status_idx").on(table.status),
  check("mail_campaigns_status_check", sql`${table.status} IN ('draft','researching','awaiting_preview_choice','awaiting_send_choice','queued','sending','paused','completed','failed','cancelled')`),
  check("mail_campaigns_preview_choice_check", sql`${table.previewChoice} IS NULL OR ${table.previewChoice} IN ('preview','send_direct')`),
]);

export const mailCampaignRecipients = pgTable("mail_campaign_recipients", {
  id: text("id").primaryKey(),
  campaignId: text("campaign_id").notNull().references(() => mailCampaigns.id, { onDelete: "cascade" }),
  universityName: text("university_name").notNull(),
  country: text("country"),
  officialWebsite: text("official_website"),
  department: text("department"),
  email: text("email").notNull(),
  contactUrl: text("contact_url"),
  sourceUrl: text("source_url").notNull(),
  verificationStatus: text("verification_status").notNull().default("unverified"),
  status: text("status").notNull().default("researched"),
  subjectCiphertext: text("subject_ciphertext"),
  bodyCiphertext: text("body_ciphertext"),
  providerMessageId: text("provider_message_id"),
  attempts: integer("attempts").notNull().default(0),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  repliedAt: timestamp("replied_at", { withTimezone: true }),
  failureReason: text("failure_reason"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [
  uniqueIndex("mail_campaign_recipients_campaign_email_idx").on(table.campaignId, table.email),
  index("mail_campaign_recipients_campaign_status_idx").on(table.campaignId, table.status),
  check("mail_campaign_recipients_verification_check", sql`${table.verificationStatus} IN ('verified','unverified','conflicting','stale')`),
  check("mail_campaign_recipients_status_check", sql`${table.status} IN ('researched','drafted','queued','sent','failed','replied','unsubscribed','suppressed')`),
]);

export const mailAgentEvents = pgTable("mail_agent_events", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => authUsers.id, { onDelete: "cascade" }),
  conversationId: text("conversation_id").references(() => mailAgentConversations.id, { onDelete: "cascade" }),
  campaignId: text("campaign_id").references(() => mailCampaigns.id, { onDelete: "cascade" }),
  eventType: text("event_type").notNull(),
  message: text("message").notNull(),
  metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: createdAt(),
}, (table) => [
  index("mail_agent_events_conversation_created_idx").on(table.conversationId, table.createdAt),
  index("mail_agent_events_campaign_created_idx").on(table.campaignId, table.createdAt),
]);


export const authFailedLoginAttempts = pgTable("auth_failed_login_attempts", {
  emailHash: text("email_hash").primaryKey(),
  attempts: integer("attempts").notNull().default(0),
  windowExpiresAt: timestamp("window_expires_at", { withTimezone: true }).notNull(),
  resetEmailSentAt: timestamp("reset_email_sent_at", { withTimezone: true }),
  updatedAt: updatedAt(),
}, (table) => [
  index("auth_failed_login_attempts_expiry_idx").on(table.windowExpiresAt),
]);

export const authFailedLoginIpAttempts = pgTable("auth_failed_login_ip_attempts", {
  emailHash: text("email_hash").notNull(),
  ipHash: text("ip_hash").notNull(),
  attempts: integer("attempts").notNull().default(0),
  windowExpiresAt: timestamp("window_expires_at", { withTimezone: true }).notNull(),
  resetEmailSentAt: timestamp("reset_email_sent_at", { withTimezone: true }),
  updatedAt: updatedAt(),
}, (table) => [
  primaryKey({ name: "auth_failed_login_ip_attempts_pk", columns: [table.emailHash, table.ipHash] }),
  index("auth_failed_login_ip_attempts_expiry_idx").on(table.windowExpiresAt),
]);


export const authSecondaryStorage = pgTable("auth_secondary_storage", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  updatedAt: updatedAt(),
}, (table) => [index("auth_secondary_storage_expiry_idx").on(table.expiresAt)]);

export const rateLimitBuckets = pgTable("rate_limit_buckets", {
  bucketKey: text("bucket_key").primaryKey(),
  count: integer("count").notNull().default(0),
  resetAt: timestamp("reset_at", { withTimezone: true }).notNull(),
  updatedAt: updatedAt(),
}, (table) => [index("rate_limit_buckets_reset_idx").on(table.resetAt)]);

export const communitySubmissions = pgTable("community_submissions", {
  id: text("id").primaryKey(),
  type: text("type").notNull(),
  universityName: text("university_name").notNull(),
  country: text("country"),
  submitterName: text("submitter_name"),
  submitterEmail: text("submitter_email"),
  feedback: text("feedback"),
  status: text("status").notNull().default("new"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [
  index("community_submissions_type_status_idx").on(table.type, table.status),
  index("community_submissions_created_idx").on(table.createdAt.desc()),
  check("community_submissions_type_check", sql`${table.type} IN ('university_request', 'feedback')`),
  check("community_submissions_status_check", sql`${table.status} IN ('new', 'reviewing', 'approved', 'rejected')`),
]);



/** Persistent progress for the resumable OpenAlex education-institution import. */
export const institutionCatalogueSync = pgTable("institution_catalogue_sync", {
  id: text("id").primaryKey(),
  cursor: text("cursor"),
  totalCount: integer("total_count").notNull().default(0),
  importedCount: integer("imported_count").notNull().default(0),
  completed: boolean("completed").notNull().default(false),
  initialized: boolean("initialized").notNull().default(false),
  lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
  updatedAt: updatedAt(),
});


/** Normalized OpenAlex institution catalogue, kept separate from curated admissions records. */
export const institutionCatalogue = pgTable("institution_catalogue", {
  openalexId: text("openalex_id").primaryKey(),
  displayName: text("display_name").notNull(),
  ror: text("ror"),
  homepageUrl: text("homepage_url"),
  imageUrl: text("image_url"),
  imageThumbnailUrl: text("image_thumbnail_url"),
  countryCode: text("country_code"),
  country: text("country"),
  city: text("city"),
  institutionType: text("institution_type").notNull().default("education"),
  worksCount: integer("works_count"),
  openalexUpdatedAt: text("openalex_updated_at"),
  lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [
  index("institution_catalogue_name_idx").on(table.displayName),
  index("institution_catalogue_country_idx").on(table.countryCode),
]);



/** Google Search-grounded university research, cached with citations and generation time. */
export const universityResearchReports = pgTable("university_research_reports", {
  id: text("id").primaryKey(),
  institutionKey: text("institution_key").notNull(),
  universityName: text("university_name").notNull(),
  country: text("country"),
  website: text("website"),
  report: text("report").notNull(),
  citations: jsonb("citations").$type<{ title: string; url: string }[]>().notNull().default([]),
  searchSuggestions: jsonb("search_suggestions").$type<string[]>().notNull().default([]),
  model: text("model").notNull(),
  generatedAt: timestamp("generated_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [
  uniqueIndex("university_research_reports_institution_key_idx").on(table.institutionKey),
  index("university_research_reports_generated_idx").on(table.generatedAt),
]);

export const adminTotp = pgTable("admin_totp", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => authUsers.id, { onDelete: "cascade" }),
  secretCiphertext: text("secret_ciphertext").notNull(),
  enabled: boolean("enabled").notNull().default(false),
  failedVerificationCount: integer("failed_verification_count").notNull().default(0),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [unique("admin_totp_user_unique").on(table.userId)]);

export const admitosMoneyTransactions = pgTable("admitos_money_transactions", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => authUsers.id, { onDelete: "cascade" }),
  applicationId: text("application_id").references(() => applications.id, { onDelete: "set null" }),
  kind: text("kind").notNull(),
  status: text("status").notNull().default("PENDING"),
  amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
  currency: varchar("currency", { length: 3 }).notNull(),
  title: text("title").notNull(),
  reference: text("reference"),
  destinationUrl: text("destination_url"),
  metadata: jsonb("metadata").notNull().default({}),
  cashfreeOrderId: text("cashfree_order_id"),
  cashfreePaymentId: text("cashfree_payment_id"),
  cashfreePaymentStatus: text("cashfree_payment_status"),
  cashfreePaymentTime: timestamp("cashfree_payment_time", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("admitos_money_transactions_user_created_idx").on(table.userId, table.createdAt.desc()),
  index("admitos_money_transactions_application_idx").on(table.applicationId),
  uniqueIndex("admitos_money_cashfree_order_unique").on(table.cashfreeOrderId).where(sql`${table.cashfreeOrderId} IS NOT NULL`),
  uniqueIndex("admitos_money_cashfree_payment_unique").on(table.cashfreePaymentId).where(sql`${table.cashfreePaymentId} IS NOT NULL`),
  index("admitos_money_cashfree_status_idx").on(table.status, table.updatedAt.desc()),
  check("admitos_money_kind_check", sql`${table.kind} IN ('TOP_UP','TOKEN_PURCHASE','DONATION','UNIVERSITY_FEE','REFUND')`),
  check("admitos_money_status_check", sql`${table.status} IN ('PENDING','REPORTED','CONFIRMED','FAILED','CANCELLED')`),
  check("admitos_money_amount_check", sql`${table.amountMinor} > 0`),
  check("admitos_money_currency_check", sql`${table.currency} ~ '^[A-Z]{3}$'`),
]);

export const admitosMoneyLedger = pgTable("admitos_money_ledger", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => authUsers.id, { onDelete: "cascade" }),
  transactionId: text("transaction_id").notNull().references(() => admitosMoneyTransactions.id, { onDelete: "restrict" }),
  entryType: text("entry_type").notNull(),
  amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
  currency: varchar("currency", { length: 3 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("admitos_money_ledger_user_currency_idx").on(table.userId, table.currency),
  unique("admitos_money_ledger_transaction_id_key").on(table.transactionId),
  check("admitos_money_ledger_type_check", sql`${table.entryType} IN ('CREDIT','DEBIT')`),
  check("admitos_money_ledger_amount_check", sql`${table.amountMinor} > 0`),
  check("admitos_money_ledger_currency_check", sql`${table.currency} ~ '^[A-Z]{3}$'`),
]);

export const admitosMoneyAdminAudit = pgTable("admitos_money_admin_audit", {
  id: text("id").primaryKey(),
  transactionId: text("transaction_id").notNull().references(() => admitosMoneyTransactions.id, { onDelete: "restrict" }),
  adminUserId: text("admin_user_id").notNull().references(() => authUsers.id, { onDelete: "restrict" }),
  action: text("action").notNull(),
  reason: text("reason").notNull(),
  previousStatus: text("previous_status").notNull(),
  newStatus: text("new_status").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("admitos_money_admin_audit_transaction_idx").on(table.transactionId, table.createdAt.desc()),
  index("admitos_money_admin_audit_admin_idx").on(table.adminUserId, table.createdAt.desc()),
  check("admitos_money_admin_audit_action_check", sql`${table.action} IN ('approve','reject')`),
  check("admitos_money_admin_audit_reason_check", sql`length(${table.reason}) BETWEEN 8 AND 500`),
]);

export const universityCourseCatalogueSync = pgTable("university_course_catalogue_sync", {
  universitySlug: text("university_slug").notNull(),
  universityName: text("university_name").notNull(),
  studyLevel: text("study_level").notNull(),
  pendingUrls: jsonb("pending_urls").$type<string[]>().notNull().default([]),
  failedUrlCounts: jsonb("failed_url_counts").$type<Record<string, number>>().notNull().default({}),
  visitedUrls: jsonb("visited_urls").$type<string[]>().notNull().default([]),
  complete: boolean("complete").notNull().default(false),
  pagesProcessed: integer("pages_processed").notNull().default(0),
  importedCount: integer("imported_count").notNull().default(0),
  lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  primaryKey({ name: "university_course_catalogue_sync_pkey", columns: [table.universitySlug, table.studyLevel] }),
  check("university_course_catalogue_sync_study_level_check", sql`${table.studyLevel} IN ('undergraduate','postgraduate')`),
]);

export const universityCourseCatalogueRecords = pgTable("university_course_catalogue_records", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  universitySlug: text("university_slug").notNull(),
  studyLevel: text("study_level").notNull(),
  courseKey: text("course_key").notNull(),
  title: text("title").notNull(),
  sourceUrl: text("source_url").notNull(),
  description: text("description"),
  qualification: text("qualification"),
  duration: text("duration"),
  academicYear: text("academic_year"),
  metadata: jsonb("metadata").notNull().default({}),
  parserVersion: integer("parser_version").notNull().default(10),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  unique("university_course_catalogue_records_university_slug_study_level_course_key_key").on(table.universitySlug, table.studyLevel, table.courseKey),
  index("university_course_catalogue_records_slug_idx").on(table.universitySlug, table.studyLevel),
  index("university_course_catalogue_records_title_idx").on(table.title),
  check("university_course_catalogue_records_study_level_check", sql`${table.studyLevel} IN ('undergraduate','postgraduate')`),
]);

export const admitosReferralCodes = pgTable("admitos_referral_codes", {
  userId: text("user_id").primaryKey().references(() => authUsers.id, { onDelete: "cascade" }),
  code: varchar("code", { length: 16 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [unique("admitos_referral_codes_code_key").on(table.code)]);

export const admitosReferralInvites = pgTable("admitos_referral_invites", {
  id: text("id").primaryKey(),
  referrerUserId: text("referrer_user_id").notNull().references(() => authUsers.id, { onDelete: "cascade" }),
  invitedEmail: text("invited_email").notNull(),
  inviteeUserId: text("invitee_user_id").references(() => authUsers.id, { onDelete: "set null" }),
  status: text("status").notNull().default("PENDING"),
  rewardTokens: integer("reward_tokens").notNull().default(1000),
  qualifiedAt: timestamp("qualified_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("admitos_referral_invites_referrer_idx").on(table.referrerUserId, table.createdAt.desc()),
  uniqueIndex("admitos_referral_invites_email_unique").on(table.invitedEmail),
  unique("admitos_referral_invites_invitee_user_id_key").on(table.inviteeUserId),
  check("admitos_referral_status_check", sql`${table.status} IN ('PENDING','QUALIFIED','REJECTED')`),
  check("admitos_referral_reward_check", sql`${table.rewardTokens} > 0 AND ${table.rewardTokens} <= 100000`),
  check("admitos_referral_email_lower_check", sql`${table.invitedEmail} = lower(${table.invitedEmail})`),
]);

export const workspaceTokenLedger = pgTable("workspace_token_ledger", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => authUsers.id, { onDelete: "cascade" }),
  entryType: text("entry_type").notNull(),
  amount: integer("amount").notNull(),
  source: text("source").notNull(),
  sourceRef: text("source_ref").notNull(),
  description: text("description").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("workspace_token_ledger_source_ref_unique").on(table.source, table.sourceRef),
  index("workspace_token_ledger_user_created_idx").on(table.userId, table.createdAt.desc()),
  check("workspace_token_ledger_type_check", sql`${table.entryType} IN ('CREDIT','DEBIT')`),
  check("workspace_token_ledger_amount_check", sql`${table.amount} > 0`),
  check("workspace_token_ledger_source_check", sql`${table.source} IN ('REFERRAL','PACKAGE_PURCHASE','WORKSPACE_USAGE','ADMIN_ADJUSTMENT')`),
]);

export const admitosPricingSettings = pgTable("admitos_pricing_settings", {
  id: text("id").primaryKey().default("default"),
  config: jsonb("config").notNull(),
  updatedBy: text("updated_by").references(() => authUsers.id, { onDelete: "set null" }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [check("admitos_pricing_settings_singleton_check", sql`${table.id} = 'default'`)]);

export const applicationEntitlementLedger = pgTable("application_entitlement_ledger", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => authUsers.id, { onDelete: "cascade" }),
  entryType: text("entry_type").notNull(),
  amount: integer("amount").notNull(),
  source: text("source").notNull(),
  sourceRef: text("source_ref").notNull(),
  description: text("description").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("application_entitlement_source_ref_unique").on(table.source, table.sourceRef),
  index("application_entitlement_user_created_idx").on(table.userId, table.createdAt.desc()),
  check("application_entitlement_type_check", sql`${table.entryType} IN ('CREDIT','DEBIT')`),
  check("application_entitlement_amount_check", sql`${table.amount} > 0`),
  check("application_entitlement_source_check", sql`${table.source} IN ('PACKAGE_PURCHASE','APPLICATION_SUBMISSION','ADMIN_ADJUSTMENT')`),
]);

export const institutionCatalogueSyncLock = pgTable("institution_catalogue_sync_lock", {
  id: integer("id").primaryKey(),
  token: text("token").notNull(),
  leaseUntil: timestamp("lease_until", { withTimezone: true }).notNull(),
});

export const universityCourseCatalogueLock = pgTable("university_course_catalogue_lock", {
  id: integer("id").primaryKey(),
  token: text("token").notNull(),
  leaseUntil: timestamp("lease_until", { withTimezone: true }).notNull(),
});

export const universityCourseCatalogueMeta = pgTable("university_course_catalogue_meta", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const institutionProfileEnrichmentSyncLock = pgTable("institution_profile_enrichment_sync_lock", {
  id: integer("id").primaryKey(),
  token: text("token").notNull(),
  leaseUntil: timestamp("lease_until", { withTimezone: true }).notNull(),
});

export const institutionProfileEnrichment = pgTable("institution_profile_enrichment", {
  institutionKey: text("institution_key").primaryKey().references(() => institutionCatalogue.openalexId, { onDelete: "cascade" }),
  status: text("status").notNull().default("pending"),
  attemptCount: integer("attempt_count").notNull().default(0),
  nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }),
  lastAttemptAt: timestamp("last_attempt_at", { withTimezone: true }),
  data: jsonb("data").notNull().default({}),
  lastError: text("last_error"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("institution_profile_enrichment_queue_idx").on(table.status, table.nextAttemptAt, table.updatedAt)]);

export const institutionCourseCatalogueRecords = pgTable("institution_course_catalogue_records", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  institutionKey: text("institution_key").notNull().references(() => institutionCatalogue.openalexId, { onDelete: "cascade" }),
  studyLevel: text("study_level").notNull().default("other"),
  courseKey: text("course_key").notNull(),
  title: text("title").notNull(),
  sourceUrl: text("source_url").notNull(),
  description: text("description"),
  qualification: text("qualification"),
  duration: text("duration"),
  metadata: jsonb("metadata").notNull().default({}),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  unique("institution_course_catalogue_records_institution_key_course_key_key").on(table.institutionKey, table.courseKey),
  index("institution_course_catalogue_institution_idx").on(table.institutionKey, table.studyLevel, table.title),
  index("institution_course_catalogue_records_title_trgm_idx").using("gin", sql`${table.title} gin_trgm_ops`),
]);

export const accountRetentionNotices = pgTable("account_retention_notices", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()::text`),
  userId: text("user_id").notNull().references(() => authUsers.id, { onDelete: "cascade" }),
  noticeType: text("notice_type").notNull(),
  lastActivityAt: timestamp("last_activity_at", { withTimezone: true }).notNull(),
  sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  unique("account_retention_notices_user_id_notice_type_last_activity_at_key").on(table.userId, table.noticeType, table.lastActivityAt),
  check("account_retention_notices_type_check", sql`${table.noticeType} IN ('30_day', '14_day', '3_day')`),
]);

export const mailAgentPreferences = pgTable("mail_agent_preferences", {
  userId: text("user_id").primaryKey().references(() => authUsers.id, { onDelete: "cascade" }),
  retentionDays: integer("retention_days").notNull().default(90),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [check("mail_agent_preferences_retention_days_check", sql`${table.retentionDays} IN (7, 30, 90, 180, 365)`)]);

export const studentHubItems = pgTable("student_hub_items", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  authorName: text("author_name"),
  kind: text("kind").notNull(),
  title: text("title").notNull(),
  body: text("body"),
  metadata: jsonb("metadata").notNull().default({}),
  moderationStatus: text("moderation_status").notNull().default("approved"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("student_hub_items_user_kind_idx").on(table.userId, table.kind, table.createdAt.desc()),
  index("student_hub_items_community_idx").on(table.kind, table.createdAt.desc()),
  check("student_hub_items_kind_check", sql`${table.kind} IN ('life_task', 'life_goal', 'life_expense', 'community_post')`),
  check("student_hub_items_moderation_status_check", sql`${table.moderationStatus} IN ('pending', 'approved', 'hidden')`),
]);

export const studentHubComments = pgTable("student_hub_comments", {
  id: text("id").primaryKey(),
  postId: text("post_id").notNull().references(() => studentHubItems.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull(),
  authorName: text("author_name"),
  body: text("body").notNull(),
  moderationStatus: text("moderation_status").notNull().default("approved"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("student_hub_comments_post_idx").on(table.postId, table.createdAt),
  check("student_hub_comments_moderation_status_check", sql`${table.moderationStatus} IN ('pending', 'approved', 'hidden')`),
]);

export const studentHubReactions = pgTable("student_hub_reactions", {
  postId: text("post_id").notNull().references(() => studentHubItems.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [primaryKey({ name: "student_hub_reactions_pkey", columns: [table.postId, table.userId] })]);

export const supportTickets = pgTable("support_tickets", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => authUsers.id, { onDelete: "cascade" }),
  userEmail: text("user_email").notNull(),
  category: text("category").notNull(),
  subject: text("subject").notNull(),
  description: text("description").notNull(),
  status: text("status").notNull().default("new"),
  adminResponse: text("admin_response"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("support_tickets_user_created_idx").on(table.userId, table.createdAt.desc()),
  index("support_tickets_status_created_idx").on(table.status, table.createdAt.desc()),
  check("support_tickets_category_check", sql`${table.category} IN ('account','applications','universities','payments','technical','other')`),
  check("support_tickets_status_check", sql`${table.status} IN ('new','in_progress','waiting_on_user','resolved')`),
]);

export const profileDocuments = pgTable("profile_documents", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => authUsers.id, { onDelete: "cascade" }),
  filename: text("filename").notNull(),
  mimeType: text("mime_type").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  encryptedContent: text("encrypted_content").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("profile_documents_user_idx").on(table.userId, table.createdAt.desc())]);

export const mailAgentTokenUsage = pgTable("mail_agent_token_usage", {
  userId: text("user_id").notNull().references(() => authUsers.id, { onDelete: "cascade" }),
  monthStart: date("month_start", { mode: "string" }).notNull(),
  inputTokens: integer("input_tokens").notNull().default(0),
  outputTokens: integer("output_tokens").notNull().default(0),
  requestCount: integer("request_count").notNull().default(0),
  estimatedRequests: integer("estimated_requests").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [primaryKey({ name: "mail_agent_token_usage_pkey", columns: [table.userId, table.monthStart] })]);
