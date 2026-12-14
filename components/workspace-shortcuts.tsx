import Link from "next/link";
import { Award, CalendarDays, GraduationCap, Sparkles, Users } from "lucide-react";
import styles from "@/components/workspace-shortcuts.module.css";

const shortcuts = [
  { title: "Admissions", detail: "Universities and applications", href: "/universities", icon: GraduationCap },
  { title: "Intelligence", detail: "Your central AI assistant", href: "/ai-advisor", icon: Sparkles },
  { title: "Opportunities", detail: "Funding and experiences", href: "/opportunities", icon: Award },
  { title: "Life", detail: "Tasks, goals and expenses", href: "/life", icon: CalendarDays },
  { title: "Community", detail: "Connect with students", href: "/community", icon: Users },
];

export function WorkspaceShortcuts() {
  return <section className={styles.section} aria-label="AdmitOS workspace">
    <div className={styles.heading}><span>YOUR ADMITOS WORKSPACE</span><strong>Everything in one place.</strong></div>
    <div className={styles.grid}>
      {shortcuts.map((item) => {
        const Icon = item.icon;
        return <Link href={item.href} className={styles.card} key={item.href}>
          <span className={styles.icon}><Icon size={18} strokeWidth={1.8} /></span>
          <span className={styles.copy}><strong>{item.title}</strong><small>{item.detail}</small></span>
          <span className={styles.arrow} aria-hidden="true">↗</span>
        </Link>;
      })}
    </div>
  </section>;
}
