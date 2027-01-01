import { and, eq, inArray, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import type { AppDatabase } from "@/db/client";
import type {
  ApplicationCreateInput,
  ApplicationUpdateInput,
  EvidenceRepository,
  OfficialSourceRepository,
  PersistentApplicationRepository,
  ProgramRepository,
  RequirementRepository,
  ScholarshipRepository,
  StudentProfileRepository,
  UniversityContactRepository,
  UniversityRepository,
} from "@/repositories/contracts";
import {
  mapAdmissionRequirementRow,
  mapApplicationDeadlineRow,
  mapApplicationDocumentRow,
  mapApplicationFieldRow,
  mapApplicationRow,
  mapApplicationRequirementMappingRow,
  mapApplicationWrittenAnswerRow,
  mapEvidenceRecordRow,
  mapOfficialSourceRow,
  mapScholarshipRow,
  mapStudentProfileRow,
  mapUniversityContactRow,
  mapUniversityProgramRow,
  mapUniversityRow,
  toApplicationDocumentInsert,
  toApplicationFieldInsert,
  toApplicationInsert,
  toApplicationRequirementMappingInsert,
  toApplicationWrittenAnswerInsert,
} from "@/db/mappers";
import {
  admissionRequirements,
  applicationDeadlines,
  applicationDocuments,
  applicationFields,
  applicationRequirementMappings,
  applicationWrittenAnswers,
  applications,
  evidenceRecords,
  officialSources,
  scholarships,
  studentProfiles,
  universityContacts,
  universityPrograms,
  universities,
} from "@/db/schema";
import { loadRowsByIds } from "./batch-load";
import type { ApplicationCopilotDraftState } from "@/types/ai";
import type { Application, OfficialSource, StudentProfile, University } from "@/types/domain";

function indexSources(rows: (typeof officialSources.$inferSelect)[]): Map<string, OfficialSource> {
  return new Map(rows.map((row) => [row.sourceId, mapOfficialSourceRow(row)]));
}

function requireSource(sources: Map<string, OfficialSource>, sourceId: string | null): OfficialSource {
  const source = sourceId ? sources.get(sourceId) : undefined;
  if (!source) throw new Error("A persisted claim references a missing source record.");
  return source;
}

function groupByUniversity<T extends { universityId: string | null }>(rows: T[]): Map<string, T[]> {
  const grouped = new Map<string, T[]>();
  for (const row of rows) {
    if (row.universityId === null) continue;
    const group = grouped.get(row.universityId) ?? [];
    group.push(row);
    grouped.set(row.universityId, group);
  }
  return grouped;
}

export function createPostgresRepositories(database: AppDatabase): {
  universityRepository: UniversityRepository;
  programRepository: ProgramRepository;
  requirementRepository: RequirementRepository;
  scholarshipRepository: ScholarshipRepository;
  sourceRepository: OfficialSourceRepository;
  evidenceRepository: EvidenceRepository;
  contactRepository: UniversityContactRepository;
  profileRepository: StudentProfileRepository;
  applicationRepository: PersistentApplicationRepository;
} {
  async function loadSources(sourceIds: readonly string[]): Promise<Map<string, OfficialSource>> {
    const sourceRows = await loadRowsByIds(sourceIds, (ids) =>
      database.select().from(officialSources).where(inArray(officialSources.sourceId, ids)),
    );
    return indexSources(sourceRows);
  }

  async function mapUniversities(rows: (typeof universities.$inferSelect)[]): Promise<University[]> {
    const universityIds = [...new Set(rows.map((row) => row.id))];
    const [programRows, requirementRows, deadlineRows, scholarshipRows, contactRows] = await Promise.all([
      loadRowsByIds(universityIds, (ids) => database.select().from(universityPrograms).where(inArray(universityPrograms.universityId, ids))),
      loadRowsByIds(universityIds, (ids) => database.select().from(admissionRequirements).where(inArray(admissionRequirements.universityId, ids))),
      loadRowsByIds(universityIds, (ids) => database.select().from(applicationDeadlines).where(inArray(applicationDeadlines.universityId, ids))),
      loadRowsByIds(universityIds, (ids) => database.select().from(scholarships).where(inArray(scholarships.universityId, ids))),
      loadRowsByIds(universityIds, (ids) => database.select().from(universityContacts).where(inArray(universityContacts.universityId, ids))),
    ]);
    const sourceIds = [
      ...rows.map((row) => row.sourceId),
      ...programRows.map((row) => row.sourceId),
      ...requirementRows.map((row) => row.sourceId),
      ...deadlineRows.map((row) => row.sourceId),
      ...scholarshipRows.map((row) => row.sourceId),
      ...contactRows.map((row) => row.sourceId),
    ];
    const sources = await loadSources(sourceIds);
    const programsByUniversity = groupByUniversity(programRows);
    const requirementsByUniversity = groupByUniversity(requirementRows);
    const deadlinesByUniversity = groupByUniversity(deadlineRows);
    const scholarshipsByUniversity = groupByUniversity(scholarshipRows);
    const contactsByUniversity = groupByUniversity(contactRows);

    return rows.map((row) => mapUniversityRow(row, {
        source: requireSource(sources, row.sourceId),
        programs: (programsByUniversity.get(row.id) ?? []).map((program) => mapUniversityProgramRow(program, requireSource(sources, program.sourceId))),
        requirements: (requirementsByUniversity.get(row.id) ?? []).map((requirement) => mapAdmissionRequirementRow(requirement, requireSource(sources, requirement.sourceId))),
        deadlines: (deadlinesByUniversity.get(row.id) ?? []).map((deadline) => mapApplicationDeadlineRow(deadline, requireSource(sources, deadline.sourceId))),
        scholarships: (scholarshipsByUniversity.get(row.id) ?? []).map((scholarship) => mapScholarshipRow(scholarship, requireSource(sources, scholarship.sourceId))),
        contacts: (contactsByUniversity.get(row.id) ?? []).map((contact) => mapUniversityContactRow(contact, requireSource(sources, contact.sourceId))),
      }));
  }

  async function mapUniversity(row: typeof universities.$inferSelect): Promise<University> {
    return (await mapUniversities([row]))[0];
  }

  const universityRepository: UniversityRepository = {
    async list() {
      const rows = await database.select().from(universities).orderBy(universities.name);
      return mapUniversities(rows);
    },
    async getBySlug(slug) {
      const [row] = await database.select().from(universities).where(eq(universities.slug, slug)).limit(1);
      return row ? mapUniversity(row) : null;
    },
  };

  const programRepository: ProgramRepository = {
    async listByUniversityId(universityId) {
      const rows = await database.select().from(universityPrograms).where(eq(universityPrograms.universityId, universityId));
      const sources = await loadSources(rows.map((row) => row.sourceId));
      return rows.map((row) => mapUniversityProgramRow(row, requireSource(sources, row.sourceId)));
    },
    async findById(id) {
      const [row] = await database.select().from(universityPrograms).where(eq(universityPrograms.id, id)).limit(1);
      if (!row) return null;
      const sources = await loadSources([row.sourceId]);
      return mapUniversityProgramRow(row, requireSource(sources, row.sourceId));
    },
  };

  const requirementRepository: RequirementRepository = {
    async listByUniversityId(universityId) {
      const rows = await database.select().from(admissionRequirements).where(eq(admissionRequirements.universityId, universityId));
      const sources = await loadSources(rows.map((row) => row.sourceId));
      return rows.map((row) => mapAdmissionRequirementRow(row, requireSource(sources, row.sourceId)));
    },
  };

  const scholarshipRepository: ScholarshipRepository = {
    async list() {
      const rows = await database.select().from(scholarships).orderBy(scholarships.name);
      const sources = await loadSources(rows.map((row) => row.sourceId));
      return rows.map((row) => mapScholarshipRow(row, requireSource(sources, row.sourceId)));
    },
  };

  const sourceRepository: OfficialSourceRepository = {
    async findById(sourceId) {
      const [row] = await database.select().from(officialSources).where(eq(officialSources.sourceId, sourceId)).limit(1);
      return row ? mapOfficialSourceRow(row) : null;
    },
  };

  const evidenceRepository: EvidenceRepository = {
    async listByUniversityId(universityId) {
      const [rows, programRows] = await Promise.all([
        database.select().from(evidenceRecords).where(eq(evidenceRecords.universityId, universityId)),
        database.select({ id: universityPrograms.id }).from(universityPrograms)
          .where(eq(universityPrograms.universityId, universityId)),
      ]);
      const sources = await loadSources(rows.map((row) => row.sourceId));
      const programIds = new Set(programRows.map((program) => program.id));
      return rows
        .filter((row) => row.programId === null || programIds.has(row.programId))
        .map((row) => mapEvidenceRecordRow(row, requireSource(sources, row.sourceId)));
    },
  };

  const contactRepository: UniversityContactRepository = {
    async listByUniversityId(universityId) {
      const rows = await database.select().from(universityContacts).where(eq(universityContacts.universityId, universityId));
      const sources = await loadSources(rows.map((row) => row.sourceId));
      return rows.map((row) => mapUniversityContactRow(row, requireSource(sources, row.sourceId)));
    },
  };

  const profileRepository: StudentProfileRepository = {
    async getCurrent() {
      throw new Error("An authenticated user is required to access a student profile.");
    },
    async getForUser(userId) {
      const [row] = await database.select().from(studentProfiles).where(eq(studentProfiles.userId, userId)).limit(1);
      return row ? mapStudentProfileRow(row) : null;
    },
    async upsertForUser(userId: string, profile: StudentProfile) {
      const [existing] = await database.select({ id: studentProfiles.id })
        .from(studentProfiles)
        .where(eq(studentProfiles.userId, userId))
        .limit(1);
      const id = existing?.id ?? randomUUID();
      const [row] = await database.insert(studentProfiles)
        .values({ id, userId, profileData: { ...profile, id } })
        .onConflictDoUpdate({
          target: studentProfiles.userId,
          set: { profileData: { ...profile, id }, updatedAt: new Date() },
        })
        .returning();
      return mapStudentProfileRow(row);
    },
  };

  async function mapApplications(rows: (typeof applications.$inferSelect)[]): Promise<Application[]> {
    const universityIds = [...new Set(rows.map((row) => row.universityId))];
    const [universityRows, sourceRows] = await Promise.all([
      loadRowsByIds(universityIds, (ids) => database.select().from(universities).where(inArray(universities.id, ids))),
      loadRowsByIds(rows.map((row) => row.sourceId), (ids) =>
        database.select().from(officialSources).where(inArray(officialSources.sourceId, ids)),
      ),
    ]);
    const universityValues = await mapUniversities(universityRows);
    const universitiesById = new Map(universityValues.map((university) => [university.id, university]));
    const sources = indexSources(sourceRows);
    return rows.map((row) => {
      const university = universitiesById.get(row.universityId);
      const source = sources.get(row.sourceId);
      if (!university || !source) throw new Error("A persisted application has missing university or provenance data.");
      return mapApplicationRow(row, { university, source });
    });
  }

  async function mapApplication(row: typeof applications.$inferSelect): Promise<Application> {
    return (await mapApplications([row]))[0];
  }

  const applicationRepository: PersistentApplicationRepository = {
    async list() {
      const rows = await database.select().from(applications).orderBy(applications.createdAt);
      return mapApplications(rows);
    },
    async listForProfile(profileId) {
      const rows = await database.select().from(applications).where(eq(applications.studentProfileId, profileId)).orderBy(applications.createdAt);
      return mapApplications(rows);
    },
    async findById(id) {
      const [row] = await database.select().from(applications).where(eq(applications.id, id)).limit(1);
      return row ? mapApplication(row) : null;
    },
    async create(input: ApplicationCreateInput) {
      if (input.programId) {
        const [program] = await database.select({ id: universityPrograms.id })
          .from(universityPrograms)
          .where(and(
            eq(universityPrograms.id, input.programId),
            eq(universityPrograms.universityId, input.universityId),
          ))
          .limit(1);
        if (!program) throw new Error("The application program does not belong to the selected university.");
      }
      const [row] = await database.insert(applications).values(toApplicationInsert(input)).returning();
      return mapApplication(row);
    },
    async updateForProfile(profileId: string, applicationId: string, input: ApplicationUpdateInput) {
      const row = await database.transaction(async (tx) => {
        const [current] = await tx.select({ id: applications.id, status: applications.status })
          .from(applications)
          .where(and(eq(applications.id, applicationId), eq(applications.studentProfileId, profileId)))
          .limit(1);
        if (!current) return null;
        if (input.status === "Submitted" && current.status !== "Submitted") {
          const [profile] = await tx.select({ userId: studentProfiles.userId })
            .from(studentProfiles).where(eq(studentProfiles.id, profileId)).limit(1);
          if (!profile?.userId) throw new Error("APPLICATION_QUOTA_ACCOUNT_MISSING");
          await tx.execute(sql`SELECT id FROM auth_user WHERE id = ${profile.userId} FOR UPDATE`);
          const submittedRows = await tx.execute(sql`
            SELECT count(*)::int AS total FROM applications a
            INNER JOIN student_profiles p ON p.id=a.student_profile_id
            WHERE p.user_id=${profile.userId} AND a.status='Submitted'
          `) as unknown as Array<{ total: number }>;
          if (Number(submittedRows[0]?.total ?? 0) >= 5) {
            const entitlementSchema = await tx.execute(sql.raw("SELECT to_regclass('application_entitlement_ledger') IS NOT NULL AS ready")) as unknown as Array<{ready:boolean}>;
            if (!entitlementSchema[0]?.ready) throw new Error("APPLICATION_QUOTA_EXCEEDED");
            const prior = await tx.execute(sql`
              SELECT id FROM application_entitlement_ledger
              WHERE user_id=${profile.userId} AND source='APPLICATION_SUBMISSION' AND source_ref=${applicationId}
              LIMIT 1
            `) as unknown as Array<{ id: string }>;
            if (!prior.length) {
              const balanceRows = await tx.execute(sql`
                SELECT COALESCE(SUM(CASE WHEN entry_type='CREDIT' THEN amount ELSE -amount END),0)::int AS balance
                FROM application_entitlement_ledger WHERE user_id=${profile.userId}
              `) as unknown as Array<{ balance: number }>;
              if (Number(balanceRows[0]?.balance ?? 0) < 1) throw new Error("APPLICATION_QUOTA_EXCEEDED");
              await tx.execute(sql`
                INSERT INTO application_entitlement_ledger (id,user_id,entry_type,amount,source,source_ref,description,created_at)
                VALUES (gen_random_uuid()::text,${profile.userId},'DEBIT',1,'APPLICATION_SUBMISSION',${applicationId},'Submitted application allowance used',now())
                ON CONFLICT (source,source_ref) DO NOTHING
              `);
            }
          }
        }
        const [updated] = await tx.update(applications)
          .set({ ...input, updatedAt: new Date() })
          .where(and(eq(applications.id, applicationId), eq(applications.studentProfileId, profileId)))
          .returning();
        return updated ?? null;
      });
      return row ? mapApplication(row) : null;
    },
    async getCopilotDraft(profileId: string, applicationId: string) {
      const [application] = await database.select({
        readinessState: applications.readinessState,
        humanReviewed: applications.humanReviewed,
      })
        .from(applications)
        .where(and(eq(applications.id, applicationId), eq(applications.studentProfileId, profileId)))
        .limit(1);
      if (!application) return null;

      const [fieldRows, documentRows, requirementRows, writtenAnswerRows] = await Promise.all([
        database.select().from(applicationFields).where(eq(applicationFields.applicationId, applicationId)),
        database.select().from(applicationDocuments).where(eq(applicationDocuments.applicationId, applicationId)),
        database.select().from(applicationRequirementMappings).where(eq(applicationRequirementMappings.applicationId, applicationId)),
        database.select().from(applicationWrittenAnswers).where(eq(applicationWrittenAnswers.applicationId, applicationId)),
      ]);

      return {
        fields: fieldRows.map(mapApplicationFieldRow),
        documents: documentRows.map(mapApplicationDocumentRow),
        requirements: requirementRows.map(mapApplicationRequirementMappingRow),
        writtenAnswers: writtenAnswerRows.map(mapApplicationWrittenAnswerRow),
        readinessState: application.readinessState,
        humanReviewed: application.humanReviewed,
      } satisfies ApplicationCopilotDraftState;
    },
    async saveCopilotDraft(profileId: string, applicationId: string, state: ApplicationCopilotDraftState) {
      return database.transaction(async (transaction) => {
        const [application] = await transaction.select().from(applications)
          .where(and(eq(applications.id, applicationId), eq(applications.studentProfileId, profileId)))
          .limit(1);
        if (!application) return false;

        await Promise.all([
          transaction.delete(applicationFields).where(eq(applicationFields.applicationId, applicationId)),
          transaction.delete(applicationDocuments).where(eq(applicationDocuments.applicationId, applicationId)),
          transaction.delete(applicationRequirementMappings).where(eq(applicationRequirementMappings.applicationId, applicationId)),
          transaction.delete(applicationWrittenAnswers).where(eq(applicationWrittenAnswers.applicationId, applicationId)),
        ]);
        if (state.fields.length) await transaction.insert(applicationFields).values(state.fields.map((field) => toApplicationFieldInsert(applicationId, field)));
        if (state.documents.length) {
          await transaction.insert(applicationDocuments).values(state.documents.map((document) =>
            toApplicationDocumentInsert(applicationId, document, document.requirementStatus ?? "NOT_ESTABLISHED"),
          ));
        }
        if (state.requirements.length) await transaction.insert(applicationRequirementMappings).values(state.requirements.map((requirement) => toApplicationRequirementMappingInsert(applicationId, requirement)));
        if (state.writtenAnswers.length) {
          await transaction.insert(applicationWrittenAnswers).values(state.writtenAnswers.map((answer) =>
            toApplicationWrittenAnswerInsert(applicationId, answer),
          ));
        }
        await transaction.update(applications)
          .set({ readinessState: state.readinessState, humanReviewed: state.humanReviewed, updatedAt: new Date() })
          .where(and(eq(applications.id, applicationId), eq(applications.studentProfileId, profileId)));
        return true;
      });
    },
  };

  return {
    universityRepository,
    programRepository,
    requirementRepository,
    scholarshipRepository,
    sourceRepository,
    evidenceRepository,
    contactRepository,
    profileRepository,
    applicationRepository,
  };
}
