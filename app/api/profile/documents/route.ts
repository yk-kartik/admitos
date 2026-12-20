import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDatabase } from "@/db/client";
import { getAuthenticatedIdentity } from "@/lib/auth";
import { encryptMailSecret, decryptMailSecret } from "@/lib/mail-crypto";
import { enforceRateLimit, rateLimitResponse } from "@/lib/rate-limit";

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ALLOWED_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

async function access(request: Request) {
  const identity = await getAuthenticatedIdentity(request.headers);
  if (identity.status !== "authenticated") {
    return { response: Response.json({ error: "Sign in to manage profile documents." }, { status: identity.status === "unavailable" ? 503 : 401 }) } as const;
  }
  const database = getDatabase();
  if (!database) return { response: Response.json({ error: "Document storage is unavailable." }, { status: 503 }) } as const;
  if (!process.env.MAIL_TOKEN_ENCRYPTION_KEY) return { response: Response.json({ error: "Encrypted document storage is not configured." }, { status: 503 }) } as const;
  await database.execute(sql`
    CREATE TABLE IF NOT EXISTS profile_documents (
      id text PRIMARY KEY,
      user_id text NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
      filename text NOT NULL,
      mime_type text NOT NULL,
      size_bytes integer NOT NULL,
      encrypted_content text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  await database.execute(sql`CREATE INDEX IF NOT EXISTS profile_documents_user_idx ON profile_documents (user_id, created_at DESC)`);
  return { user: identity.user, database } as const;
}

export async function GET(request: Request) {
  const state = await access(request);
  if ("response" in state) return state.response;
  try {
    const url = new URL(request.url);
    const downloadId = url.searchParams.get("download");
    if (downloadId) {
      const rows = await state.database.execute(sql`
        SELECT filename, mime_type AS "mimeType", encrypted_content AS "encryptedContent"
        FROM profile_documents WHERE id = ${downloadId} AND user_id = ${state.user.id} LIMIT 1
      `);
      const file = (rows as unknown as Array<{ filename: string; mimeType: string; encryptedContent: string }>)[0];
      if (!file) return Response.json({ error: "Document not found." }, { status: 404 });
      const bytes = Buffer.from(decryptMailSecret(file.encryptedContent), "base64");
      return new Response(new Uint8Array(bytes), {
        headers: {
          "Content-Type": file.mimeType,
          "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
    const rows = await state.database.execute(sql`
      SELECT id, filename, mime_type AS "mimeType", size_bytes AS "sizeBytes", created_at AS "createdAt"
      FROM profile_documents WHERE user_id = ${state.user.id}
      ORDER BY created_at DESC LIMIT 100
    `);
    return Response.json({ data: rows });
  } catch {
    return Response.json({ error: "Could not load profile documents." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const state = await access(request);
  if ("response" in state) return state.response;
  const limit = await enforceRateLimit({ policy: "mutation", request, userId: state.user.id });
  if (!limit.allowed) return rateLimitResponse(limit);
  try {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return Response.json({ error: "Choose a document to upload." }, { status: 400 });
    if (!ALLOWED_TYPES.has(file.type)) return Response.json({ error: "Upload a PDF, JPG, PNG, or DOCX file." }, { status: 415 });
    if (file.size < 1 || file.size > MAX_FILE_SIZE) return Response.json({ error: "Files must be smaller than 10 MB." }, { status: 413 });
    const filename = file.name.replace(/[\\/\r\n\0]/g, "_").slice(0, 180);
    const content = Buffer.from(await file.arrayBuffer()).toString("base64");
    const encryptedContent = encryptMailSecret(content);
    const id = randomUUID();
    await state.database.execute(sql`
      INSERT INTO profile_documents (id, user_id, filename, mime_type, size_bytes, encrypted_content)
      VALUES (${id}, ${state.user.id}, ${filename}, ${file.type}, ${file.size}, ${encryptedContent})
    `);
    return Response.json({ data: { id, filename, mimeType: file.type, sizeBytes: file.size } }, { status: 201 });
  } catch (error) {
    console.error("Profile document upload failed", error);
    return Response.json({ error: "Could not securely store this document." }, { status: 503 });
  }
}

export async function DELETE(request: Request) {
  const state = await access(request);
  if ("response" in state) return state.response;
  const limit = await enforceRateLimit({ policy: "mutation", request, userId: state.user.id });
  if (!limit.allowed) return rateLimitResponse(limit);
  try {
    const body = await request.json().catch(() => null) as { id?: unknown } | null;
    const id = typeof body?.id === "string" ? body.id : "";
    if (!id) return Response.json({ error: "Choose a document to delete." }, { status: 400 });
    const deleted = await state.database.execute(sql`
      DELETE FROM profile_documents WHERE id = ${id} AND user_id = ${state.user.id} RETURNING id
    `);
    if (!(deleted as unknown[]).length) return Response.json({ error: "Document not found." }, { status: 404 });
    return Response.json({ deleted: true });
  } catch {
    return Response.json({ error: "Could not delete this document." }, { status: 503 });
  }
}
