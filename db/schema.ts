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
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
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
}, (table) => [uniqueIndex("auth_user_email_idx").on(table.email)]);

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
}, (table) => [index("mail_drafts_user_idx").on(table.userId)]);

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
  index("mail_agent_token_usage_events_user_created_idx").on(table.userId, table.createdAt),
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
  primaryKey({ columns: [table.emailHash, table.ipHash] }),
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
  index("community_submissions_created_idx").on(table.createdAt),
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
