import { OpportunityWorkspace } from "@/components/hub-workspaces";
import { scholarshipOpportunities } from "@/data/scholarships";
import { noIndexMetadata } from "@/lib/site-metadata";

export const metadata = noIndexMetadata("Opportunities", "Explore scholarships, internships, research, and competitions with AdmitOS.");

export default function OpportunitiesPage() {
  return <OpportunityWorkspace opportunities={scholarshipOpportunities} />;
}
