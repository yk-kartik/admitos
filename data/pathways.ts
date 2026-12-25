import type { StudyPathway } from "@/types";

/**
 * General route-planning examples. These are not institution-specific eligibility
 * decisions; applicants must verify entry and credit recognition with each university.
 */
export const studyPathways: StudyPathway[] = [
  {
    id: "direct-entry",
    title: "Direct entry",
    description: "Apply directly to a degree after completing the qualification accepted by the university.",
    duration: "Programme-dependent",
    stages: [
      { title: "Check entry requirements", detail: "Match your current qualification, subjects, grades and English-language evidence to the chosen programme.", duration: "Before applying" },
      { title: "Prepare and submit an application", detail: "Use the university's official application route and provide the documents requested for your course and intake.", duration: "By the course deadline" },
      { title: "Respond to the admission decision", detail: "Review any conditions, provide outstanding evidence and follow the university's enrolment instructions.", duration: "After the decision" }
    ],
    considerations: ["Accepted school or prior qualification", "Required subjects and grades", "English-language evidence", "Course deadline and application route"]
  },
  {
    id: "foundation-route",
    title: "Foundation route",
    description: "Consider a preparatory programme when the university offers one for applicants who do not yet meet direct-entry requirements.",
    duration: "Set by the provider",
    stages: [
      { title: "Confirm a recognised foundation option", detail: "Check that the foundation programme is offered by the university or an approved partner and is suitable for your intended degree.", duration: "Before applying" },
      { title: "Complete the foundation programme", detail: "Meet the provider's academic, attendance and progression requirements.", duration: "As specified by provider" },
      { title: "Confirm progression to the degree", detail: "Check the required grades and whether progression is guaranteed, conditional or subject to a separate selection process.", duration: "At completion" }
    ],
    considerations: ["Whether foundation study is required", "Approved provider and progression agreement", "Progression grades", "Additional fees and visa implications"]
  },
  {
    id: "transfer-entry",
    title: "Transfer or advanced entry",
    description: "Ask the university to assess completed higher-education study for possible credit recognition or advanced standing.",
    duration: "Determined by the university",
    stages: [
      { title: "Check transfer availability", detail: "Confirm that the university and specific programme consider transfer or advanced-entry applications for your intake.", duration: "Before applying" },
      { title: "Submit academic evidence", detail: "Provide official transcripts, module descriptions, credit values and any syllabus documents requested.", duration: "During application" },
      { title: "Receive a credit decision", detail: "The university decides which prior learning, if any, can count toward the degree and which year of entry is available.", duration: "After assessment" }
    ],
    considerations: ["Transfer policy for the exact course", "Module-level syllabus and learning outcomes", "Credit equivalence and grades", "Whether Year 1 restart is required"]
  }
];
