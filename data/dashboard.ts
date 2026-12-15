import type { DashboardMetric, DashboardTask, DashboardApplicationPreview, DashboardScholarshipPreview } from "@/types/domain";

export const dashboardMetrics: DashboardMetric[] = [];
export const upcomingTasks: DashboardTask[] = [];
export const sampleApplications: DashboardApplicationPreview[] = [];
export const scholarshipPreview: DashboardScholarshipPreview = {
  title: "No verified scholarship matches yet",
  category: "PROFILE REQUIRED",
  award: "—",
  note: "Connect your profile to search verified funding opportunities.",
};
