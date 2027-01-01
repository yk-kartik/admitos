"use client";

import Link from "next/link";
import { LegalFooter } from "@/components/legal-footer";
import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";

type DirectoryInstitution = {
  id: string;
  name: string;
  country: string | null;
  city: string | null;
};

function slugify(value: string) {
  return value.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function LandingPage() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [universities, setUniversities] = useState<DirectoryInstitution[]>([]);
  const [directoryLoading, setDirectoryLoading] = useState(true);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const landingRef = useRef<HTMLDivElement>(null);
  const heroRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/universities/search?limit=10&cursor=*", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const payload = await response.json() as { data?: DirectoryInstitution[] };
        if (!response.ok) throw new Error("University directory unavailable");
        setUniversities(Array.isArray(payload.data) ? payload.data.slice(0, 4) : []);
      })
      .catch((error) => {
        if (!(error instanceof Error && error.name === "AbortError")) setUniversities([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setDirectoryLoading(false);
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    function closeDropdown(event: MouseEvent) {
      if (!dropdownRef.current?.contains(event.target as Node)) setMenuOpen(false);
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuOpen(false);
    }
    document.addEventListener("click", closeDropdown);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("click", closeDropdown);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, []);

  useEffect(() => {
    const landing = landingRef.current;
    landing?.setAttribute("data-animated", "true");
    if (!landing || !("IntersectionObserver" in window)) {
      landing?.querySelectorAll<HTMLElement>("[data-reveal]").forEach((element) => element.classList.add("is-visible"));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          entry.target.classList.toggle("is-visible", entry.isIntersecting);
        });
      },
      { rootMargin: "0px 0px -10% 0px", threshold: 0.12 },
    );
    landing.querySelectorAll<HTMLElement>("[data-reveal]").forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const hero = heroRef.current;
    if (!hero || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    function moveAmbientLight(event: PointerEvent) {
      const bounds = hero!.getBoundingClientRect();
      const landing = landingRef.current;
      landing?.style.setProperty("--pointer-x", `${((event.clientX - bounds.left) / bounds.width) * 100}%`);
      landing?.style.setProperty("--pointer-y", `${((event.clientY - bounds.top) / bounds.height) * 100}%`);
    }
    hero.addEventListener("pointermove", moveAmbientLight);
    return () => hero.removeEventListener("pointermove", moveAmbientLight);
  }, []);

  const [requestPending, setRequestPending] = useState(false);
  const [requestMessage, setRequestMessage] = useState("");
  const [requestFailed, setRequestFailed] = useState(false);

  async function submitRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setRequestPending(true);
    setRequestMessage("");
    setRequestFailed(false);
    try {
      const response = await fetch("/api/community-submissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "university_request",
          universityName: values.get("universityName"),
          country: values.get("country"),
          submitterEmail: values.get("submitterEmail"),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message || "Could not submit your request.");
      form.reset();
      setRequestMessage("Request received! Our team can now review it.");
    } catch (error) {
      setRequestFailed(true);
      setRequestMessage(error instanceof Error ? error.message : "Could not submit your request. Please try again.");
    } finally {
      setRequestPending(false);
    }
  }


  return (
    <div className="landing-page" id="top" ref={landingRef}>
      <header className="landing-header">
        <div className="landing-wrap">
          <nav className="landing-nav" aria-label="Main">
            <Link className="landing-logo" href="#top"><i>Admit</i>OS</Link>
            <div className={`landing-dropdown${menuOpen ? " open" : ""}`} ref={dropdownRef}>
              <button className="landing-nav-link" type="button" aria-expanded={menuOpen} aria-controls="landing-menu" onClick={(event) => { event.stopPropagation(); setMenuOpen((open) => !open); }}>
                Universities ▾
              </button>
              <div className="landing-menu" id="landing-menu">
                <a href="#universities" onClick={() => setMenuOpen(false)}>Browse universities<small>Explore the global directory</small></a>
                <a href="#request" onClick={() => setMenuOpen(false)}>Request a university<small>Tell us what is missing</small></a>
              </div>
            </div>
            <Link className="landing-nav-link landing-nav-search" href="/universities" aria-label="Search universities">
              <span className="landing-nav-search-full">Search universities</span>
              <span className="landing-nav-search-short">Search</span>
            </Link>
            <a className="landing-nav-link landing-nav-optional" href="#about">About us</a>
            <Link className="landing-login" href="/sign-in" aria-label="Log in or sign up" title="Log in / Sign up">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" /></svg>
            </Link>
          </nav>
        </div>
      </header>

      <main id="main-content">
        <div className="landing-wrap landing-hero" ref={heroRef}>
          <div className="landing-hero-copy" data-reveal="hero">
            <h1>Your <span className="landing-underlined">uni era</span> starts here.</h1>
            <p className="landing-lede">Applying abroad is a lot. Deadlines, documents, requirements written like riddles. AdmitOS keeps it all in one place so you can stop screaming into your notes app.</p>
            <div className="landing-ctas">
              <Link className="landing-btn landing-btn-main" href="/sign-in">Get started, no cap</Link>
              <a className="landing-btn" href="#universities">Browse universities</a>
            </div>
            <form className="landing-university-search" action="/universities" method="get">
              <label htmlFor="landing-university-search">Search university information without signing in</label>
              <div>
                <input id="landing-university-search" name="q" type="search" placeholder="University, country or programme" />
                <button className="landing-btn landing-btn-main" type="submit">Search</button>
              </div>
            </form>
            <p className="landing-note">You decide everything. We just do the boring organising.</p>
          </div>
          <div className="landing-board" aria-hidden="true" data-reveal="hero-board">
            <div className="landing-pin landing-p1">Deadline in 12 days<small>lowkey fine. (it is not fine)</small></div>
            <div className="landing-pin landing-p2">SOP: draft 4<small>draft 1 was a cry for help</small></div>
            <div className="landing-pin landing-p3">Transcript uploaded<small>main character behaviour</small></div>
            <div className="landing-pin landing-p4">Requirements: decoded<small>it&apos;s giving clarity</small></div>
            <div className="landing-pin landing-p5">Application: 80% done<small>go sit down, you earned it</small></div>
          </div>
        </div>

        <section id="universities" data-reveal="section">
          <div className="landing-wrap">
            <h2 data-reveal="heading">Explore universities</h2>
            <p className="landing-sub" data-reveal="heading">Start with real institution records from the AdmitOS global directory. Open a profile to review the information and available sources.</p>
            {directoryLoading ? (
              <p className="landing-muted" role="status">Loading universities…</p>
            ) : universities.length ? (
              <div className="landing-unis" role="list" aria-label="Universities from the global directory" data-reveal="universities">
                {universities.map((item, index) => (
                  <Link
                    role="listitem"
                    className="landing-uni"
                    style={{ "--reveal-index": index } as CSSProperties}
                    key={item.id}
                    href={`/universities/${slugify(item.name)}?id=${encodeURIComponent(item.id)}`}
                  >
                    {item.name}
                    <small>{[item.city, item.country].filter(Boolean).join(", ") || "Location not listed"}</small>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="landing-muted" role="status">The directory preview is temporarily unavailable. You can still search the full directory.</p>
            )}
            <div className="landing-ctas">
              <Link className="landing-btn landing-btn-main" href="/universities">Explore all universities</Link>
            </div>
          </div>
        </section>

        <section className="landing-ask" id="request" data-reveal="section">
          <div className="landing-wrap">
            <div data-reveal="heading"><h2>Your uni not here? Say less.</h2><p className="landing-sub landing-sub-tight">Tell us where you&apos;re aiming and we&apos;ll add it. The more specific, the faster it happens.</p></div>
            <form className="landing-card" data-reveal="card" onSubmit={submitRequest}>
              <label htmlFor="landing-university">University name</label>
              <input id="landing-university" name="universityName" required maxLength={200} placeholder="e.g. University of Somewhere" />
              <label htmlFor="landing-country">Country</label>
              <input id="landing-country" name="country" required maxLength={120} placeholder="e.g. Germany" />
              <label htmlFor="landing-email">Your email (so we can tell you when it&apos;s live)</label>
              <input id="landing-email" name="submitterEmail" type="email" required maxLength={320} placeholder="you@email.com" />
              <button className="landing-btn landing-btn-main" type="submit" disabled={requestPending}>{requestPending ? "Sending..." : "Request this uni"}</button>
              {requestMessage && <p className={requestFailed ? "landing-error" : "landing-ok"} role={requestFailed ? "alert" : "status"}>{requestMessage}</p>}
            </form>
          </div>
        </section>


        <section className="landing-about-section" id="about" data-reveal="section"><div className="landing-wrap landing-about"><div data-reveal="heading"><h2>About us</h2></div><div data-reveal="about-copy"><p>AdmitOS is built for students applying to universities abroad. We keep your profile, requirements and deadlines in one place, and we back what we tell you with real evidence instead of vibes.</p><p>AI helps with the wording. You make the calls, always. We never submit anything for you.</p></div></div></section>
      </main>
      <footer className="landing-footer"><div className="landing-wrap">AdmitOS · made with caffeine and mild panic.</div></footer>
      <LegalFooter />
    </div>
  );
}
