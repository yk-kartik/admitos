import "server-only";

export type AdmitOSRole = "admin" | "editor" | "viewer" | "student";

function emailsFromEnvironment(name: string): Set<string> {
  return new Set((process.env[name] ?? "").split(",").map((email) => email.trim().toLowerCase()).filter(Boolean));
}

export function getAdmitOSRole(email: string | null | undefined): AdmitOSRole {
  const normalized = email?.trim().toLowerCase();
  if (!normalized) return "student";
  if (emailsFromEnvironment("ADMITOS_ADMIN_EMAILS").has(normalized)) return "admin";
  if (emailsFromEnvironment("ADMITOS_EDITOR_EMAILS").has(normalized)) return "editor";
  if (emailsFromEnvironment("ADMITOS_VIEWER_EMAILS").has(normalized)) return "viewer";
  return "student";
}

const ROLE_LEVEL: Record<AdmitOSRole, number> = { student: 0, viewer: 1, editor: 2, admin: 3 };

export function hasMinimumRole(email: string | null | undefined, minimum: Exclude<AdmitOSRole, "student">): boolean {
  return ROLE_LEVEL[getAdmitOSRole(email)] >= ROLE_LEVEL[minimum];
}

export function isAdminEmail(email: string | null | undefined): boolean {
  return getAdmitOSRole(email) === "admin";
}
