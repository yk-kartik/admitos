import { Sparkles } from "lucide-react";
import Link from "next/link";
import { navigationItems } from "@/data/navigation";
import { AccountNavigation } from "@/components/account-navigation";

type AuthUser = { id: string; email: string; name: string };
type SidebarProps = {
  activePath: string;
  mobileOpen: boolean;
  onNavigate: () => void;
  initialUser: AuthUser | null;
};

function isActivePath(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  const matches = pathname === href || pathname.startsWith(`${href}/`);
  if (!matches) return false;
  // Prefer the most specific destination so Mail is not highlighted together
  // with Mugiwara when the agent route is open.
  return !navigationItems.some((item) =>
    item.href !== href &&
    item.href.startsWith(`${href}/`) &&
    (pathname === item.href || pathname.startsWith(`${item.href}/`)),
  );
}

export function Sidebar({ activePath, mobileOpen, onNavigate, initialUser }: SidebarProps) {
  return (
    <aside className={`sidebar${mobileOpen ? " sidebar-open" : ""}`} aria-label="Main navigation">
      <Link className="brand-row" href="/" onClick={onNavigate}>
        <span className="brand-mark" aria-hidden="true">A</span>
        <span className="brand-wordmark">admit<span>OS</span></span>
      </Link>

      <nav className="primary-nav" aria-label="Workspace navigation">
        {[
          { title: "OVERVIEW", hrefs: ["/dashboard", "/ai-advisor"] },
          { title: "ADMISSIONS", hrefs: ["/universities", "/scholarships", "/pathways", "/applications", "/application-copilot"] },
          { title: "BUDGET & FINANCES", hrefs: ["/budget"] },
          { title: "OPPORTUNITIES & LIFE", hrefs: ["/opportunities", "/life", "/community"] },
          { title: "ADMITOS TOOLS", hrefs: ["/mail", "/mail/agent"] },
          { title: "ACCOUNT", hrefs: ["/profile"] },
        ].map((group) => {
          const items = navigationItems.filter((item) => group.hrefs.includes(item.href));
          if (!items.length) return null;
          return (
            <div className="nav-group" key={group.title}>
              <div className="nav-group-title">{group.title}</div>
              <div className="nav-group-links">
                {items.map((item) => {
                  const Icon = item.icon;
                  const active = isActivePath(activePath, item.href);
                  return (
                    <Link
                      key={item.href}
                      className={`nav-link${active ? " nav-link-active" : ""}`}
                      href={item.href}
                      title={item.href === "/mail/agent" ? "AdmitOS Workforce" : item.label}
                      aria-current={active ? "page" : undefined}
                      onClick={onNavigate}
                    >
                      <Icon size={17} strokeWidth={1.8} aria-hidden="true" />
                      <span className="nav-label">{item.href === "/mail/agent" ? "AdmitOS Workforce" : item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="sidebar-bottom">
        <div className="cycle-card">
          <span className="cycle-icon" aria-hidden="true"><Sparkles size={16} strokeWidth={1.8} /></span>
          <span className="cycle-copy">
            <span>YOUR JOURNEY</span>
            <strong>One step at a time</strong>
          </span>
        </div>
        <AccountNavigation activePath={activePath} onNavigate={onNavigate} variant="sidebar" initialUser={initialUser} />
      </div>
    </aside>
  );
}
