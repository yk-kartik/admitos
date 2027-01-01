"use client";

import {
  ChevronRight,
  Menu,
  PanelLeft,
  PanelLeftClose,
  Search,
  SunMoon,
  X,
} from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { navigationItems } from "@/data/navigation";
import { Sidebar } from "@/components/sidebar";
import { AccountNavigation } from "@/components/account-navigation";
import { LegalFooter } from "@/components/legal-footer";

type AuthUser = { id: string; email: string; name: string };
type AppShellProps = {
  children: ReactNode;
  initialUser: AuthUser | null;
};

export function AppShell({ children, initialUser }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [themeReady, setThemeReady] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const mobileToggleRef = useRef<HTMLButtonElement>(null);
  const wasMobileOpenRef = useRef(false);

  const closeMobileNav = useCallback(() => setMobileOpen(false), []);

  useEffect(() => {
    if (searchOpen) searchInputRef.current?.focus();
  }, [searchOpen]);

  useEffect(() => {
    if (wasMobileOpenRef.current && !mobileOpen) mobileToggleRef.current?.focus();
    wasMobileOpenRef.current = mobileOpen;
  }, [mobileOpen]);

  // Read the saved preference after hydration. Reading localStorage in the
  // state initializer can disagree with the server render and overwrite the
  // user's saved theme during hydration.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        setTheme(window.localStorage.getItem("admitos-theme") === "dark" ? "dark" : "light");
      } catch {
        setTheme("light");
      } finally {
        setThemeReady(true);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!themeReady) return;
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem("admitos-theme", theme);
    } catch {
      // Theme still applies for this session when storage is unavailable.
    }
  }, [theme, themeReady]);

  if (pathname === "/") {
    return children;
  }

  const standalonePage = [
    { href: "/admin", label: "Admin" },
    { href: "/pricing", label: "Pricing" },
    { href: "/terms-and-conditions", label: "Terms & Conditions" },
    { href: "/refunds-and-cancellations", label: "Refunds & Cancellations" },
    { href: "/sign-in", label: "Sign in" },
    { href: "/reset-password", label: "Reset password" },
  ].find((item) => pathname === item.href || pathname.startsWith(`${item.href}/`));
  const currentPage = standalonePage?.label ?? [...navigationItems]
    .sort((left, right) => right.href.length - left.href.length)
    .find((item) =>
      item.href === "/"
        ? pathname === "/"
        : pathname === item.href || pathname.startsWith(`${item.href}/`),
    )?.label ?? "Workspace";

  return (
    <div className={`app-frame${sidebarCollapsed ? " sidebar-collapsed" : ""}`}>
      <Sidebar
        activePath={pathname}
        initialUser={initialUser}
        mobileOpen={mobileOpen}
        onNavigate={closeMobileNav}
      />
      {mobileOpen && (
        <button
          className="sidebar-backdrop"
          type="button"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <div className="app-column">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="icon-button desktop-sidebar-toggle"
              type="button"
              aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              aria-pressed={sidebarCollapsed}
              title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              onClick={() => setSidebarCollapsed((collapsed) => !collapsed)}
            >
              {sidebarCollapsed ? <PanelLeft size={18} /> : <PanelLeftClose size={18} />}
            </button>
            <button
              ref={mobileToggleRef}
              className="icon-button mobile-nav-toggle"
              type="button"
              aria-label={mobileOpen ? "Close navigation" : "Open navigation"}
              aria-controls="workspace-sidebar"
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen((open) => !open)}
            >
              {mobileOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
            <div className="breadcrumbs" aria-label="Breadcrumb">
              <span>Workspace</span>
              <ChevronRight size={13} aria-hidden="true" />
              <strong>{currentPage}</strong>
            </div>
          </div>

          <div className="topbar-actions">
            <button
              className="icon-button theme-toggle"
              type="button"
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              aria-pressed={theme === "dark"}
              title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              onClick={() => setTheme((current) => current === "light" ? "dark" : "light")}
            >
              <SunMoon size={17} strokeWidth={1.8} aria-hidden="true" />
            </button>
            <div className={`search-box${searchOpen ? " search-box-open" : ""}`}>
              <button
                className="search-expand-button"
                type="button"
                aria-label={searchOpen ? "Close workspace search" : "Open workspace search"}
                aria-expanded={searchOpen}
                onClick={() => setSearchOpen((open) => !open)}
              >
                {searchOpen ? <X size={15} aria-hidden="true" /> : <Search size={15} aria-hidden="true" />}
              </button>
              <input
                ref={searchInputRef}
                type="search"
                aria-label="Search workspace"
                placeholder="Search workspace"
                tabIndex={searchOpen ? 0 : -1}
                onKeyDown={(event) => {
                  if (event.key === "Escape") setSearchOpen(false);
                  if (event.key === "Enter") {
                    const query = event.currentTarget.value.trim();
                    if (query) {
                      router.push(`/universities?q=${encodeURIComponent(query)}`);
                      setSearchOpen(false);
                    }
                  }
                }}
              />
            </div>
            <AccountNavigation activePath={pathname} variant="topbar" initialUser={initialUser} />
          </div>
        </header>

        <main id="main-content" className="page-content">
          {children}
        </main>
        <LegalFooter />
      </div>
    </div>
  );
}