import { randomUUID } from "node:crypto";
import { desc, eq, sql } from "drizzle-orm";
import { headers } from "next/headers";
import { getDatabase } from "@/db/client";
import { communitySubmissions } from "@/db/schema";
import { getAdminGate } from "@/lib/admin-2fa";

type SubmissionType = "university_request" | "feedback";
type SubmissionStatus = "new" | "reviewing" | "approved" | "rejected";

async function ensureSubmissionTable(database: NonNullable<ReturnType<typeof getDatabase>>) {
  await database.execute(sql`
    CREATE TABLE IF NOT EXISTS community_submissions (
      id text PRIMARY KEY,
      type text NOT NULL CHECK (type IN ('university_request', 'feedback')),
      university_name text NOT NULL,
      country text,
      submitter_name text,
      submitter_email text,
      feedback text,
      status text NOT NULL DEFAULT 'new'
        CHECK (status IN ('new', 'reviewing', 'approved', 'rejected')),
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  await database.execute(sql`CREATE INDEX IF NOT EXISTS community_submissions_type_status_idx ON community_submissions (type, status)`);
  await database.execute(sql`CREATE INDEX IF NOT EXISTS community_submissions_created_idx ON community_submissions (created_at DESC)`);
}

async function requireAdmin() {
  const gate = await getAdminGate(await headers());
  if (gate.status !== "authenticated") {
    return { response: Response.json({ error: { message: "Admin sign-in required." } }, { status: gate.status === "unavailable" ? 503 : gate.status === "unauthenticated" ? 401 : 403 }) };
  }
  if (gate.role !== "admin") return { response: Response.json({ error: { message: "Admin role required for private submissions." } }, { status: 403 }) };
  if (!gate.verified) {
    return { response: Response.json({ error: { message: "Authenticator verification required." } }, { status: 403 }) };
  }
  return { user: gate.user };
}

export async function POST(request: Request): Promise<Response> {
  try {
    const database = getDatabase();
    if (!database) return Response.json({ error: { message: "Submissions are temporarily unavailable. Please try again later." } }, { status: 503 });
    const body = await request.json() as Record<string, unknown>;
    const type = body.type as SubmissionType;
    const universityName = typeof body.universityName === "string" ? body.universityName.trim() : "";
    const country = typeof body.country === "string" ? body.country.trim() : "";
    const submitterName = typeof body.submitterName === "string" ? body.submitterName.trim() : "";
    const submitterEmail = typeof body.submitterEmail === "string" ? body.submitterEmail.trim().toLowerCase() : "";
    const feedback = typeof body.feedback === "string" ? body.feedback.trim() : "";

    if (type !== "university_request" && type !== "feedback") {
      return Response.json({ error: { message: "Choose a valid submission type." } }, { status: 400 });
    }
    if (!universityName || universityName.length > 200 || country.length > 120) {
      return Response.json({ error: { message: "Enter a valid university name and country." } }, { status: 400 });
    }
    if (type === "university_request" && (!submitterEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(submitterEmail))) {
      return Response.json({ error: { message: "Enter a valid email address so we can follow up." } }, { status: 400 });
    }
    if (submitterEmail && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(submitterEmail) || submitterEmail.length > 320)) {
      return Response.json({ error: { message: "Enter a valid email address." } }, { status: 400 });
    }
    if (submitterName.length > 120 || feedback.length > 3000 || (type === "feedback" && feedback.length < 10)) {
      return Response.json({ error: { message: "Feedback must be between 10 and 3,000 characters." } }, { status: 400 });
    }

    await ensureSubmissionTable(database);
    const [created] = await database.insert(communitySubmissions).values({
      id: randomUUID(),
      type,
      universityName,
      country: country || null,
      submitterName: submitterName || null,
      submitterEmail: submitterEmail || null,
      feedback: feedback || null,
    }).returning({ id: communitySubmissions.id });

    return Response.json({ data: { id: created.id, received: true } }, { status: 201 });
  } catch (error) {
    console.error("Community submission failed", error);
    return Response.json({ error: { message: "We could not save your submission. Please try again." } }, { status: 500 });
  }
}

export async function GET(): Promise<Response> {
  const access = await requireAdmin();
  if ("response" in access && access.response) return access.response;
  try {
    const database = getDatabase();
    if (!database) return Response.json({ error: { message: "Database is unavailable." } }, { status: 503 });
    await ensureSubmissionTable(database);
    const submissions = await database.select().from(communitySubmissions).orderBy(desc(communitySubmissions.createdAt)).limit(1000);
    return Response.json({ data: submissions });
  } catch (error) {
    console.error("Admin submissions could not be loaded", error);
    return Response.json({ error: { message: "Could not load submissions." } }, { status: 500 });
  }
}

export async function PATCH(request: Request): Promise<Response> {
  const access = await requireAdmin();
  if ("response" in access && access.response) return access.response;
  try {
    const database = getDatabase();
    if (!database) return Response.json({ error: { message: "Database is unavailable." } }, { status: 503 });
    const body = await request.json() as { id?: unknown; status?: unknown };
    const id = typeof body.id === "string" ? body.id : "";
    const status = body.status as SubmissionStatus;
    if (!id || !["new", "reviewing", "approved", "rejected"].includes(status)) {
      return Response.json({ error: { message: "Choose a valid submission and status." } }, { status: 400 });
    }
    await ensureSubmissionTable(database);
    const [updated] = await database.update(communitySubmissions)
      .set({ status, updatedAt: new Date() })
      .where(eq(communitySubmissions.id, id))
      .returning({ id: communitySubmissions.id });
    if (!updated) return Response.json({ error: { message: "Submission not found." } }, { status: 404 });
    return Response.json({ data: { id: updated.id, status } });
  } catch (error) {
    console.error("Admin submission update failed", error);
    return Response.json({ error: { message: "Could not update this submission." } }, { status: 500 });
  }
}
