import { BudgetCalculator } from "@/components/budget-calculator";
import { PageHeading } from "@/components/ui/page-heading";
import { publicPageMetadata } from "@/lib/site-metadata";

export const metadata = publicPageMetadata(
  "/budget",
  "Study Budget Calculator",
  "Plan tuition, accommodation, living costs and travel in your preferred currency.",
);

export default function BudgetPage() {
  return (
    <div className="workspace-page">
      <PageHeading
        eyebrow="FINANCIAL PLANNING"
        title="Study budget"
        description="Estimate the real cost of studying abroad, compare currencies and plan your yearly spend."
        badge="BUDGET PLANNER"
      />
      <BudgetCalculator />
    </div>
  );
}
