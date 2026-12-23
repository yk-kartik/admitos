import type { University } from "@/components/university/types";
import universityOfCambridge from "./university-of-cambridge.json";
import kingsCollegeLondon from "./kings-college-london.json";
import imperialCollegeLondon from "./imperial-college-london.json";
import universityCollegeLondon from "./university-college-london.json";
import universityOfEdinburgh from "./university-of-edinburgh.json";
import universityOfOxford from "./university-of-oxford.json";
import universityOfManchester from "./university-of-manchester.json";
import londonSchoolOfEconomics from "./london-school-of-economics.json";
import universityOfWarwick from "./university-of-warwick.json";
import universityOfBristol from "./university-of-bristol.json";

const profiles: Record<string, University> = {
  "university-of-cambridge": universityOfCambridge as University,
  "kings-college-london": kingsCollegeLondon as University,
  "imperial-college-london": imperialCollegeLondon as University,
  "university-college-london": universityCollegeLondon as University,
  "university-of-edinburgh": universityOfEdinburgh as University,
  "university-of-oxford": universityOfOxford as University,
  "university-of-manchester": universityOfManchester as University,
  "london-school-of-economics": londonSchoolOfEconomics as University,
  "university-of-warwick": universityOfWarwick as University,
  "university-of-bristol": universityOfBristol as University,
};

export const universityProfileSlugs = Object.keys(profiles);

export function getUniversityProfile(slug: string): University | null {
  return profiles[slug] ?? null;
}
