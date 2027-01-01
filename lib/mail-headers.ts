const CONTROL_CHARS = /[\r\n\u0000-\u001f\u007f]/g;
export function sanitizeHeaderValue(value: unknown, maxLength = 900): string {
  if (typeof value !== "string") return "";
  return value.replace(CONTROL_CHARS, " ").replace(/\s+/g, " ").trim().slice(0, maxLength);
}
export function sanitizeEmailAddress(value: unknown): string {
  const clean=sanitizeHeaderValue(value,320);
  return /^[^\s<>(),;:"\\]+@[^\s<>(),;:"\\]+\.[^\s<>(),;:"\\]+$/.test(clean) ? clean : "";
}
export function sanitizeMessageId(value: unknown): string {
  const clean=sanitizeHeaderValue(value,998);
  return /^<[^<>\s]+@[^<>\s]+>$/.test(clean) ? clean : "";
}
export function sanitizeReferences(value: unknown): string {
  const clean=sanitizeHeaderValue(value,8000);
  return [...new Set(clean.match(/<[^<>\s]+@[^<>\s]+>/g) ?? [])].slice(-20).join(" ");
}
export function encodeMimeSubject(value: unknown): string {
  const clean=sanitizeHeaderValue(value,900);
  return /^[\x20-\x7e]*$/.test(clean) ? clean : `=?UTF-8?B?${Buffer.from(clean,"utf8").toString("base64")}?=`;
}
