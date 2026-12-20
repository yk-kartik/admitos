"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";

const universities = [
  {
    name: "Northbridge University",
    country: "Canada",
    programs: [["Computer Science", "BSc · 4 yrs"], ["Business Analytics", "MSc · 1 yr"], ["Psychology", "BA · 4 yrs"], ["Data Science", "MSc · 2 yrs"]],
    feedback: [["Campus is huge but the people are chill.", "Aisha, CS '25"], ["Admin replies fast. Shocking, I know.", "Marco, MSc"], ["Winters are a personality test.", "Priya, BA"]],
  },
  {
    name: "Lakeshore Institute",
    country: "Germany",
    programs: [["Mechanical Engineering", "BEng · 3.5 yrs"], ["Robotics", "MSc · 2 yrs"], ["Architecture", "BA · 3 yrs"]],
    feedback: [["Cheap tuition, big brain energy.", "Jonas, MEng"], ["German paperwork builds character.", "Leila, MSc"], ["Labs are genuinely elite.", "Sam, BEng"]],
  },
  {
    name: "Harbourview College",
    country: "UK",
    programs: [["Economics", "BSc · 3 yrs"], ["International Relations", "BA · 3 yrs"], ["Law", "LLB · 3 yrs"], ["Film Studies", "BA · 3 yrs"]],
    feedback: [["Seminars are small, nowhere to hide.", "Tom, Econ"], ["Society fair is chaos. Love it.", "Zara, IR"], ["Rent is not a joke tho.", "Chen, Law"]],
  },
  {
    name: "Summit State University",
    country: "USA",
    programs: [["Biology", "BS · 4 yrs"], ["Public Health", "MPH · 2 yrs"], ["Design", "BFA · 4 yrs"]],
    feedback: [["Sports games are an entire religion.", "Riley, Bio"], ["Great scholarships if you apply early.", "Nadia, MPH"], ["Dorm food: it's trying its best.", "Ben, Design"]],
  },
] as const;

type Tab = "programs" | "feedback";

export function LandingPage() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [universityIndex, setUniversityIndex] = useState(0);
  const [tab, setTab] = useState<Tab>("programs");
  const dropdownRef = useRef<HTMLDivElement>(null);
  const landingRef = useRef<HTMLDivElement>(null);
  const heroRef = useRef<HTMLDivElement>(null);
  const university = universities[universityIndex];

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
  const [feedbackPending, setFeedbackPending] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState("");

  async function submitRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setRequestPending(true);
    setRequestMessage("");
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
      setRequestMessage(error instanceof Error ? error.message : "Could not submit your request. Please try again.");
    } finally {
      setRequestPending(false);
    }
  }

  async function submitFeedback(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setFeedbackPending(true);
    setFeedbackMessage("");
    try {
      const response = await fetch("/api/community-submissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "feedback",
          universityName: university.name,
          country: university.country,
          submitterName: values.get("submitterName"),
          submitterEmail: values.get("submitterEmail"),
          feedback: values.get("feedback"),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message || "Could not submit feedback.");
      form.reset();
      setFeedbackMessage("Thanks! Your feedback has been sent to the AdmitOS team.");
    } catch (error) {
      setFeedbackMessage(error instanceof Error ? error.message : "Could not submit feedback. Please try again.");
    } finally {
      setFeedbackPending(false);
    }
  }

  return (
    <div className="landing-page" ref={landingRef}>
      <header className="landing-header">
        <div className="landing-wrap">
          <nav className="landing-nav" aria-label="Main">
            <Link className="landing-logo" href="#top"><i>Admit</i>OS</Link>
            <div className={`landing-dropdown${menuOpen ? " open" : ""}`} ref={dropdownRef}>
              <button className="landing-nav-link" type="button" aria-expanded={menuOpen} aria-controls="landing-menu" onClick={(event) => { event.stopPropagation(); setMenuOpen((open) => !open); }}>
                Universities ▾
              </button>
              <div className="landing-menu" id="landing-menu">
                <a href="#universities" onClick={() => { setTab("programs"); setMenuOpen(false); }}>Programs<small>Find your next chapter</small></a>
                <a href="#universities" onClick={() => { setTab("feedback"); setMenuOpen(false); }}>Feedback<small>Students spilling the tea</small></a>
                <a href="#request" onClick={() => setMenuOpen(false)}>Can&apos;t find yours?<small>Ask us to add it</small></a>
              </div>
            </div>
            <a className="landing-nav-link landing-nav-optional" href="#partners">Partners</a>
            <a className="landing-nav-link landing-nav-optional" href="#about">About us</a>
            <Link className="landing-login" href="/sign-in" aria-label="Log in or sign up" title="Log in / Sign up">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" /></svg>
            </Link>
          </nav>
        </div>
      </header>

      <main id="top">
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
            <h2 data-reveal="heading">Pick your campus</h2>
            <p className="landing-sub" data-reveal="heading">Tap a university to see its programs, or read what students actually said about it.</p>
            <div className="landing-explore">
              <div className="landing-unis" role="group" aria-label="Universities" data-reveal="universities">
                {universities.map((item, index) => (
                  <button className="landing-uni" style={{ "--reveal-index": index } as CSSProperties} key={item.name} type="button" aria-pressed={index === universityIndex} onClick={() => setUniversityIndex(index)}>
                    {item.name}<small>{item.country}</small>
                  </button>
                ))}
              </div>
              <div className="landing-panel" aria-live="polite" data-reveal="panel">
                <h3>{university.name}</h3><span className="landing-muted">{university.country}</span>
                <div className="landing-tabs" role="tablist">
                  <button className="landing-tab" type="button" role="tab" aria-selected={tab === "programs"} onClick={() => setTab("programs")}>Programs</button>
                  <button className="landing-tab" type="button" role="tab" aria-selected={tab === "feedback"} onClick={() => setTab("feedback")}>Feedback</button>
                </div>
                {tab === "programs" ? (
                  <ul className="landing-programs">{university.programs.map(([name, details]) => <li key={name}>{name}<small>{details}</small></li>)}</ul>
                ) : (
                  <>
                    {university.feedback.map(([quote, author]) => <div className="landing-feedback" key={author}><p>{quote}</p><cite>{author}</cite></div>)}
                    <span className="landing-tag">Sample feedback</span>
                    <form className="landing-card landing-feedback-form" onSubmit={submitFeedback}>
                      <h4>Share your experience</h4>
                      <label htmlFor="landing-feedback-name">Your name (optional)</label>
                      <input id="landing-feedback-name" name="submitterName" maxLength={120} placeholder="Your name" />
                      <label htmlFor="landing-feedback-email">Email (optional)</label>
                      <input id="landing-feedback-email" name="submitterEmail" type="email" maxLength={320} placeholder="you@email.com" />
                      <label htmlFor="landing-feedback-text">Your feedback</label>
                      <textarea id="landing-feedback-text" name="feedback" required minLength={10} maxLength={3000} rows={4} placeholder="What should other students know?" />
                      <button className="landing-btn landing-btn-main" type="submit" disabled={feedbackPending}>{feedbackPending ? "Sending..." : "Send feedback"}</button>
                      {feedbackMessage && <p className="landing-ok" role="status">{feedbackMessage}</p>}
                    </form>
                  </>
                )}
              </div>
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
              {requestMessage && <p className="landing-ok" role="status">{requestMessage}</p>}
            </form>
          </div>
        </section>

        <section id="partners" data-reveal="section"><div className="landing-wrap"><h2 data-reveal="heading">Partners</h2><p className="landing-sub" data-reveal="heading">Universities, counsellors and student groups who keep the info real.</p><div className="landing-chips" data-reveal="chips"><div>Partner one</div><div>Partner two</div><div>Partner three</div><div>Want to be here?</div></div></div></section>
        <section className="landing-about-section" id="about" data-reveal="section"><div className="landing-wrap landing-about"><div data-reveal="heading"><h2>About us</h2></div><div data-reveal="about-copy"><p>AdmitOS is built for students applying to universities abroad. We keep your profile, requirements and deadlines in one place, and we back what we tell you with real evidence instead of vibes.</p><p>AI helps with the wording. You make the calls, always. We never submit anything for you.</p></div></div></section>
      </main>
      <footer className="landing-footer"><div className="landing-wrap">AdmitOS · made with caffeine and mild panic.</div></footer>
    </div>
  );
}
