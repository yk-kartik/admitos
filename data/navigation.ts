import {
  Award,
  Bot,
  Building2,
  Calculator,
  CalendarDays,
  ClipboardList,
  Compass,
  FilePenLine,
  House,
  Mail,
  Sparkles,
  Trophy,
  Users,
  UserRound,
} from "lucide-react";
import type { NavigationItem } from "@/types";

export const navigationItems: NavigationItem[] = [
  { label: "Home", href: "/dashboard", icon: House },
  { label: "AdmitOS Intelligence", href: "/ai-advisor", icon: Sparkles },
  { label: "Admissions", href: "/universities", icon: Building2 },
  { label: "Budget Calculator", href: "/budget", icon: Calculator },
  { label: "Scholarships", href: "/scholarships", icon: Award },
  { label: "Pathway Planner", href: "/pathways", icon: Compass },
  { label: "Application Tracker", href: "/applications", icon: ClipboardList },
  { label: "Application Copilot", href: "/application-copilot", icon: FilePenLine },
  { label: "Opportunities", href: "/opportunities", icon: Trophy },
  { label: "Life", href: "/life", icon: CalendarDays },
  { label: "Community", href: "/community", icon: Users },
  { label: "AdmitOS Mail", href: "/mail", icon: Mail },
  { label: "Mugiwara", href: "/mail/agent", icon: Bot },
  { label: "Student Profile", href: "/profile", icon: UserRound },
];
