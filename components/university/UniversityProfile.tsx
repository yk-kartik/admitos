"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import type { Fact, Field, PhotoField, University } from "./types";
import "./university.css";

const NA = "Not available";
const safe = (url?: string | null) => (url && /^(https?:\/\/|\/(?!\/))/.test(url) ? url : undefined);
const photoReady = (photo: PhotoField) => Boolean(safe(photo.value) && safe(photo.sourceUrl) && photo.licenseName && photo.credit);

function Value({ field }: { field?: Field }) {
  const source = safe(field?.sourceUrl);
  const status = field?.verificationStatus;
  const verificationLabel = status === "verified" && field?.verifiedAt
    ? "Verified " + field.verifiedAt
    : status === "stale" ? "Stale · last checked " + (field?.verifiedAt ?? "unknown")
    : status === "conflicting" ? "Conflicting sources"
    : status === "mock" ? "Mock data"
    : status === "missing-source" ? "Source missing"
    : "Unverified";
  if (field?.value === null || field?.value === undefined || field.value === "") return <span className="uni-na">{NA}{source ? <> · <a href={source} target="_blank" rel="noopener noreferrer">Check official source</a></> : null}</span>;
  return <span className="uni-value">{field.value}<small>{source ? <a href={source} target="_blank" rel="noopener noreferrer">Source</a> : "Source not recorded"}{" · "}{verificationLabel}</small></span>;
}
function Facts({ items }: { items: Fact[] }) {
  if (!items.length) return <p className="uni-na">No sourced information is available in AdmitOS for this section yet.</p>;
  return <dl className="uni-facts">{items.map((item) => <div key={item.label}><dt>{item.label}</dt><dd><Value field={item.data} /></dd></div>)}</dl>;
}

function ExternalLink({ field, children }: { field: Field; children: string }) {
  const href = safe(field.value);
  return href ? <a className="uni-button" href={href} target="_blank" rel="noopener noreferrer">{children}</a> : <span className="uni-button uni-button-muted">{children}: {NA}</span>;
}

function CurrencyConverter() {
  const [amount, setAmount] = useState("1000");
  const [rate, setRate] = useState<number | null>(null);
  const [rateDate, setRateDate] = useState<string | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/currency/gbp-inr", { signal: controller.signal })
      .then(async (response) => {
        const payload = await response.json() as { rate?: number; date?: string; error?: string };
        if (!response.ok || typeof payload.rate !== "number") throw new Error(payload.error ?? "Exchange rate unavailable.");
        setRate(payload.rate);
        setRateDate(payload.date ?? null);
      })
      .catch((caught) => {
        if (caught instanceof Error && caught.name !== "AbortError") setError("Live GBP to INR rate is temporarily unavailable.");
      });
    return () => controller.abort();
  }, []);
  const numericAmount = Number(amount);
  const converted = rate !== null && Number.isFinite(numericAmount) && numericAmount >= 0 ? numericAmount * rate : null;
  return <aside className="uni-currency" aria-label="Pound sterling to Indian rupee converter">
    <div><strong>GBP → INR converter</strong><small>Indicative conversion · not a university fee quote</small></div>
    <label>Amount in GBP (£)<input type="number" min="0" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
    <p>{converted === null ? (error || "Loading exchange rate…") : "≈ " + new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(converted)}</p>
    <small>{rate !== null ? "1 GBP = " + rate.toFixed(4) + " INR" + (rateDate ? " · rate date " + rateDate : "") : "Exchange rate refreshes every 12 hours when provider data changes."}</small>
  </aside>;
}

function InstitutionLogo({ name, logoUrl, websiteUrl }: { name: string; logoUrl?: string | null; websiteUrl?: string | null }) {
  const candidates = [
    safe(logoUrl),
    websiteUrl ? "https://www.google.com/s2/favicons?domain_url=" + encodeURIComponent(websiteUrl) + "&sz=256" : undefined,
    websiteUrl ? (() => {
      try { const url = new URL(websiteUrl); return url.origin + "/favicon.ico"; } catch { return undefined; }
    })() : undefined,
  ].filter((value, index, values): value is string => Boolean(value) && values.indexOf(value) === index);
  const [candidateIndex, setCandidateIndex] = useState(0);
  const initials = name.split(/\\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("");
  const candidate = candidates[candidateIndex];
  return (
    <div className="uni-institution-logo" aria-label={name + " logo"}>
      {candidate ? (
        <Image
          key={candidate}
          src={candidate}
          alt={name + " logo"}
          width={96}
          height={96}
          unoptimized
          priority
          loading="eager"
          fetchPriority="high"
          onError={() => setCandidateIndex((index) => index + 1)}
        />
      ) : (
        <span className="uni-institution-logo-fallback" aria-hidden="true">{initials || "U"}</span>
      )}
    </div>
  );
}

function Background({ photo }: { photo: PhotoField }) {
  if (!photoReady(photo)) return <div className="uni-background uni-background-empty" aria-hidden="true" />;
  return <Image className="uni-background" src={safe(photo.value) ?? ""} alt={photo.alt ?? ""} width={1920} height={1080} sizes="100vw" loading="eager" fetchPriority="high" decoding="async" />;
}

type DiscoveredPhoto = PhotoField & { width: number; height: number; caption: string };

type Props = { data: University; onSave?: (slug: string) => void; onCompare?: (slug: string) => void };

export default function UniversityProfile({ data, onSave, onCompare }: Props) {
  const name = data.name.value ?? NA;
  const tabs = ["Home", "Overview", "Courses", "Admissions", "Fees", "Rankings", "Campus", "Gallery"];
  const [current, setCurrent] = useState(0);
  const [popup, setPopup] = useState<{ title: string; facts?: Fact[]; image?: string; caption?: string } | null>(null);
  const [discoveredPhotos, setDiscoveredPhotos] = useState<DiscoveredPhoto[]>([]);
  const slides = useRef<(HTMLElement | null)[]>([]);
  const busy = useRef(false);
  const modalRef = useRef<HTMLDivElement>(null);
  const modalTriggerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!popup) {
      modalTriggerRef.current?.focus();
      modalTriggerRef.current = null;
      return;
    }
    const modal = modalRef.current;
    const focusable = () => modal?.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])') ?? [];
    focusable()[0]?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setPopup(null);
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusable();
      const first = items[0], last = items[items.length - 1];
      if (!first || !last) return;
      if (!modal?.contains(document.activeElement)) {
        event.preventDefault();
        first.focus();
        return;
      }
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [popup]);

  const photoCity = data.overview.facts.find((item) => item.label.toLowerCase() === "city")?.data.value;
  const photoCountry = data.overview.facts.find((item) => item.label.toLowerCase() === "country")?.data.value;
  const existingPhotoCount = (photoReady(data.heroPhoto) ? 1 : 0) + data.gallery.filter((item) => photoReady(item.photo)).length;

  useEffect(() => {
    const name = data.name.value;
    if (!name || existingPhotoCount >= 7) return;
    const params = new URLSearchParams({ name });
    if (photoCity) params.set("city", String(photoCity));
    if (photoCountry) params.set("country", String(photoCountry));
    const controller = new AbortController();
    fetch("/api/universities/images?" + params, { signal: controller.signal })
      .then(async (response) => {
        const payload = await response.json() as { data?: DiscoveredPhoto[] };
        if (!response.ok) throw new Error("University photos are temporarily unavailable.");
        setDiscoveredPhotos(Array.isArray(payload.data) ? payload.data.filter((item) => photoReady(item)) : []);
      })
      .catch((caught) => {
        if (caught instanceof Error && caught.name !== "AbortError") setDiscoveredPhotos([]);
      });
    return () => controller.abort();
  }, [data.slug, data.name.value, existingPhotoCount, photoCity, photoCountry]);

  const go = useCallback(async (index: number) => {
    if (busy.current || popup || index === current || index < 0 || index >= tabs.length) return;
    const from = slides.current[current], to = slides.current[index];
    const text = from?.querySelector<HTMLElement>(".uni-content");
    if (!from || !to || !text) return;
    busy.current = true;
    const animations = [
      text.animate([{ transform: "scale(1)", opacity: 1 }, { transform: "scale(3.6)", opacity: 0 }], { duration: 650, easing: "cubic-bezier(.6,0,.9,.4)", fill: "forwards" }),
      from.animate([{ filter: "blur(0)" }, { filter: "blur(0)", offset: 0.4 }, { filter: "blur(16px)" }], { duration: 650, fill: "forwards" }),
    ];
    try {
      await Promise.all(animations.map((animation) => animation.finished));
      setCurrent(index);
      await to.animate([{ filter: "blur(16px)", transform: "scale(1.08)" }, { filter: "blur(0)", transform: "scale(1)" }], { duration: 750, easing: "cubic-bezier(.7,0,.3,1)" }).finished;
    } catch {
      // Animation cancellation is expected when a route changes.
    } finally {
      animations.forEach((animation) => animation.cancel());
      busy.current = false;
    }
  }, [current, popup, tabs.length]);

  useEffect(() => {
    let lastWheelAt = 0, touchY: number | null = null, contentTop = 0;
    const content = () => slides.current[current]?.querySelector<HTMLElement>(".uni-content");
    const canScroll = (direction: number, top = content()?.scrollTop ?? 0) => {
      const element = content();
      if (!element) return true;
      return direction > 0 ? top + element.clientHeight < element.scrollHeight - 2 : top > 0;
    };
    const wheel = (event: WheelEvent) => {
      if (popup || canScroll(event.deltaY)) return;
      event.preventDefault();
      const now = Date.now();
      if (now - lastWheelAt > 180 && Math.abs(event.deltaY) > 4) {
        lastWheelAt = now;
        void go(current + Math.sign(event.deltaY));
      }
    };
    const key = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && ["INPUT", "TEXTAREA", "SELECT"].includes(event.target.tagName)) return;
      if (["ArrowDown", "PageDown"].includes(event.key)) void go(current + 1);
      if (["ArrowUp", "PageUp"].includes(event.key)) void go(current - 1);
      if (event.key === "Escape") setPopup(null);
    };
    const start = (event: TouchEvent) => { touchY = event.touches[0]?.clientY ?? null; contentTop = content()?.scrollTop ?? 0; };
    const end = (event: TouchEvent) => {
      if (touchY === null) return;
      const delta = touchY - (event.changedTouches[0]?.clientY ?? touchY);
      touchY = null;
      if (Math.abs(delta) > 50 && !canScroll(delta, contentTop)) void go(current + Math.sign(delta));
    };
    addEventListener("wheel", wheel, { passive: false });
    addEventListener("keydown", key);
    addEventListener("touchstart", start, { passive: true });
    addEventListener("touchend", end, { passive: true });
    return () => {
      removeEventListener("wheel", wheel); removeEventListener("keydown", key);
      removeEventListener("touchstart", start); removeEventListener("touchend", end);
    };
  }, [current, go, popup]);

  const slide = (index: number, photo: PhotoField | null, children: ReactNode) => (
    <section key={tabs[index]} ref={(element) => { slides.current[index] = element; }} className={"uni-slide " + (index === current ? "uni-slide-active " : "") + (index === 7 ? "uni-gallery-slide" : "")} aria-hidden={index !== current} inert={index !== current}>
      {photo && index === current && <Background photo={photo} />}<div className="uni-content">{children}</div>
    </section>
  );
  const section = (index: number, item: University["overview"]) => slide(index, item.photo, <><p className="uni-eyebrow">{item.title}</p><h2>{item.title}</h2><Facts items={item.facts} />{index === 4 && <CurrencyConverter />}</>);
  const heroPhoto = photoReady(data.heroPhoto) ? data.heroPhoto : discoveredPhotos[0] ?? data.heroPhoto;
  const institutionLogo = safe(data.logo?.value);
  const existingGallery = data.gallery.filter((item) => photoReady(item.photo));
  const discoveredGallery = discoveredPhotos.map((photo, index) => ({
    name: photo.alt ?? "University campus photo " + (index + 1),
    caption: photo.caption,
    photo,
  }));
  const galleryItems = [...existingGallery, ...discoveredGallery]
    .filter((item, index, items) => items.findIndex((candidate) => candidate.photo.value === item.photo.value) === index)
    .slice(0, 12);

  const share = async (trigger: HTMLElement) => {
    modalTriggerRef.current = trigger;
    try { await navigator.clipboard.writeText(window.location.href); setPopup({ title: "Link copied" }); }
    catch { setPopup({ title: "Copy the link from your address bar" }); }
  };

  return <div className="uni-profile">
    <header className="uni-header">
      <Link className="uni-brand" href="/universities" aria-label="Back to AdmitOS universities">AdmitOS <span>UNIVERSITY PROFILE</span></Link>
      <nav aria-label="University profile sections">{tabs.map((tab, index) => <button key={tab} className={index === current ? "uni-tab-active" : ""} onClick={() => void go(index)} aria-current={index === current ? "page" : undefined}>{tab}</button>)}</nav>
      <Link className="uni-button uni-back-home" href="/" aria-label="Back to AdmitOS home">← Back to AdmitOS</Link>
    </header>
    {slide(0, heroPhoto, <>
      <p className="uni-eyebrow">ADMITOS · UNIVERSITY PROFILE</p>
      {data.logo?.value || data.website.value ? <InstitutionLogo key={data.slug + ":" + (institutionLogo ?? "") + ":" + (data.website.value ?? "")} name={name} logoUrl={institutionLogo} websiteUrl={data.website.value} /> : null}
      <h1 aria-label={name}>{Array.from(name).map((character, index) => <span key={index} className="uni-letter" style={{ animationDelay: Math.min(index * 18, 700) + "ms" }}>{character === " " ? "\u00a0" : character}</span>)}</h1>
      <p className="uni-tagline">{data.tagline.value ? <Value field={data.tagline} /> : "Explore the university’s sourced courses, admissions guidance, fees and campus information."}</p>
      <div className="uni-actions">
        <ExternalLink field={data.applyUrl}>Apply</ExternalLink><ExternalLink field={data.website}>Official website</ExternalLink>
        {onSave && <button className="uni-button uni-ghost" onClick={() => onSave(data.slug)}>♡ Save</button>}
        {onCompare && <button className="uni-button uni-ghost" onClick={() => onCompare(data.slug)}>Compare</button>}
        <button className="uni-button uni-ghost" onClick={(event) => void share(event.currentTarget)}>Share</button>
      </div>
      <p className="uni-data-note">Information is shown only when a source is recorded. Unverified fields are labelled.</p>
    </>)}
    {section(1, data.overview)}
    {slide(2, data.courses.photo, <>
      <p className="uni-eyebrow">STUDY OPTIONS</p><h2>Courses</h2>
      {!data.courses.items.length && <div className="uni-empty-data"><p className="uni-na">Course listings have not been imported for this institution yet. Check the university’s official catalogue for current programmes.</p><ExternalLink field={data.website}>Official university website</ExternalLink></div>}
      {data.courses.items.map((course) => <article className="uni-course" key={course.name}>
        <button className="uni-course-title" onClick={(event) => {
          modalTriggerRef.current = event.currentTarget;
          setPopup({ title: course.name, facts: course.facts });
        }}>{course.name}</button>
        <ExternalLink field={course.officialUrl}>Official course page</ExternalLink>
      </article>)}
    </>)}
    {section(3, data.admissions)}{section(4, data.fees)}{section(5, data.rankings)}{section(6, data.campus)}
    {slide(7, null, <>
      <p className="uni-eyebrow">CAMPUS PHOTOGRAPHY</p><h2>Gallery</h2>
      <div className="uni-gallery">
        {!galleryItems.length && <p className="uni-na">{NA}</p>}
        {galleryItems.map((item) => <article key={item.name} className="uni-gallery-card">
          <button type="button" className="uni-gallery-image-button" aria-label={`View ${item.name} photo`} onClick={(event) => {
            if (!photoReady(item.photo)) return;
            modalTriggerRef.current = event.currentTarget;
            setPopup({ title: item.name, image: safe(item.photo.value), caption: item.caption });
          }} disabled={!photoReady(item.photo)}>
            {photoReady(item.photo) ? <Image src={safe(item.photo.value) ?? ""} alt="" width={480} height={320} sizes="(max-width: 600px) 45vw, (max-width: 900px) 45vw, 25vw" loading="lazy" decoding="async" /> : <span className="uni-photo-unavailable">Photo not available</span>}
          </button>
          <span className="uni-gallery-caption"><b>{item.name}</b>{item.caption}{photoReady(item.photo) && <small>{item.photo.credit} · {item.photo.licenseName} · <a href={safe(item.photo.sourceUrl)} target="_blank" rel="noopener noreferrer">Source & licence</a></small>}</span>
        </article>)}
      </div>
    </>)}
    <div className="uni-navigation"><span>{String(current + 1).padStart(2, "0")} / {String(tabs.length).padStart(2, "0")}</span><button aria-label="Next section" onClick={() => void go((current + 1) % tabs.length)}>↓</button></div>
    {popup && <div ref={modalRef} className="uni-modal" role="dialog" aria-modal="true" aria-label={popup.title} onClick={() => setPopup(null)}>
      <div className="uni-modal-panel" onClick={(event) => event.stopPropagation()}>
        <h3>{popup.title}</h3>{popup.image && <Image src={popup.image} alt={popup.title} width={1200} height={800} sizes="(max-width: 720px) 92vw, 720px" />}{popup.caption && <p>{popup.caption}</p>}
        {popup.facts && <Facts items={popup.facts} />}<button className="uni-button" autoFocus onClick={() => setPopup(null)}>Close</button>
      </div>
    </div>}
  </div>;
}
