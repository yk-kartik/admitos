export type Field<T = string> = {
  value: T | null;
  sourceUrl: string | null;
  verifiedAt: string | null;
  verificationStatus?: "verified" | "unverified" | "mock" | "missing-source" | "stale" | "conflicting";
};
export type PhotoField = Field<string> & { alt: string | null; licenseName: string | null; credit: string | null };
export type Fact = { label: string; data: Field };
export type Course = { name: string; facts: Fact[]; officialUrl: Field };
export type Section = { id: string; title: string; photo: PhotoField; facts: Fact[] };
export type University = {
  slug: string; name: Field; tagline: Field; website: Field; applyUrl: Field; heroPhoto: PhotoField; logo?: Field<string>;
  courses: { photo: PhotoField; items: Course[] };
  admissions: Section; fees: Section; rankings: Section; overview: Section; campus: Section;
  gallery: { name: string; caption: string; photo: PhotoField }[];
};