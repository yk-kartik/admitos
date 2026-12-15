import type { University } from "@/types/domain";

/**
 * No sample university records are shipped as real catalogue data.
 * The live directory is backed by OpenAlex; institution-specific admissions facts
 * must be separately sourced and verified.
 */
export const universities: University[] = [];

export function getUniversityBySlug(slug: string) {
  return universities.find((university) => university.slug === slug);
}
