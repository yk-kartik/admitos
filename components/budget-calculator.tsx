"use client";

import { ArrowLeftRight, Calculator, RefreshCw, Sparkles } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { University, UniversityProgram } from "@/types/domain";
import styles from "./budget-calculator.module.css";

const CURRENCIES = [
  ["INR", "Indian Rupee"], ["USD", "US Dollar"], ["GBP", "British Pound"],
  ["EUR", "Euro"], ["CAD", "Canadian Dollar"], ["AUD", "Australian Dollar"],
  ["NZD", "New Zealand Dollar"], ["SGD", "Singapore Dollar"], ["AED", "UAE Dirham"],
  ["JPY", "Japanese Yen"], ["CNY", "Chinese Yuan"], ["CHF", "Swiss Franc"],
  ["KRW", "South Korean Won"], ["HKD", "Hong Kong Dollar"], ["MYR", "Malaysian Ringgit"],
  ["THB", "Thai Baht"], ["ZAR", "South African Rand"], ["BRL", "Brazilian Real"],
] as const;

type Props = { compact?: boolean };
type UniversityResponse = { data?: University[]; dataSource?: string };

function parseDurationYears(duration: string | null | undefined): number | null {
  if (!duration) return null;
  const match = duration.match(/(\\d+(?:\\.\\d+)?)\\s*(?:-|to)?\\s*(?:years?|yrs?)/i);
  if (!match) return null;
  const years = Number(match[1]);
  return Number.isFinite(years) && years > 0 && years <= 10 ? years : null;
}

function parseTuition(value: string | null | undefined): { amount: number; currency: string } | null {
  if (!value || /not provided|unknown|tbc|varies|mock/i.test(value)) return null;
  const currency = /£|\\bGBP\\b/i.test(value) ? "GBP"
    : /€|\\bEUR\\b/i.test(value) ? "EUR"
    : /\\$|\\bUSD\\b/i.test(value) ? "USD"
    : /₹|\\bINR\\b/i.test(value) ? "INR"
    : /\\bCAD\\b/i.test(value) ? "CAD"
    : /\\bAUD\\b/i.test(value) ? "AUD"
    : /\\bNZD\\b/i.test(value) ? "NZD"
    : /\\bSGD\\b/i.test(value) ? "SGD"
    : null;
  const numeric = value.replace(/,/g, "").match(/\\d+(?:\\.\\d+)?/);
  if (!currency || !numeric) return null;
  const amount = Number(numeric[0]);
  return Number.isFinite(amount) && amount > 0 ? { amount, currency } : null;
}

export function BudgetCalculator({ compact = false }: Props) {
  const [currency, setCurrency] = useState("INR");
  const [convertTo, setConvertTo] = useState("GBP");
  const [costs, setCosts] = useState({ tuition: "", accommodation: "", living: "", travel: "", insurance: "", other: "" });
  const [funding, setFunding] = useState("");
  const [universities, setUniversities] = useState<University[]>([]);
  const [selectedUniversity, setSelectedUniversity] = useState("");
  const [selectedProgram, setSelectedProgram] = useState("");
  const [universityLoading, setUniversityLoading] = useState(true);
  const [universityError, setUniversityError] = useState("");
  const [rates, setRates] = useState<Record<string, number>>({});
  const [rateDate, setRateDate] = useState<string | null>(null);
  const [lastChecked, setLastChecked] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [rateError, setRateError] = useState("");

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const response = await fetch("/api/universities", { cache: "no-store" });
        if (!response.ok) throw new Error("University data is temporarily unavailable.");
        const payload = await response.json() as UniversityResponse;
        if (!Array.isArray(payload.data)) throw new Error("University data could not be read.");
        if (active) {
          setUniversities(payload.data);
          setSelectedUniversity(payload.data[0]?.slug ?? "");
          setSelectedProgram(payload.data[0]?.programs[0]?.id ?? "");
        }
      } catch (error) {
        if (active) setUniversityError(error instanceof Error ? error.message : "Could not load universities.");
      } finally {
        if (active) setUniversityLoading(false);
      }
    })();
    return () => { active = false; };
  }, []);

  const university = universities.find((item) => item.slug === selectedUniversity) ?? null;
  const program = university?.programs.find((item) => item.id === selectedProgram) ?? null;
  const verifiedTuition = program?.source.verificationStatus === "verified" && Boolean(program.source.sourceUrl)
    ? parseTuition(program.annualTuition)
    : null;
  const durationYears = parseDurationYears(program?.duration);

  useEffect(() => {
    if (!verifiedTuition) return;
    setCosts((current) => ({ ...current, tuition: String(verifiedTuition.amount) }));
    setCurrency(verifiedTuition.currency);
  }, [verifiedTuition?.amount, verifiedTuition?.currency]);

  const refreshRates = useCallback(async () => {
    setLoading(true);
    setRateError("");
    try {
      const response = await fetch(`/api/currency-rates?base=${encodeURIComponent(currency)}`, { cache: "no-store" });
      if (!response.ok) throw new Error("Rates are temporarily unavailable.");
      const data = await response.json() as { rates?: Record<string, number>; date?: string };
      if (!data.rates || typeof data.rates !== "object") throw new Error("The rate provider returned an invalid response.");
      setRates(data.rates);
      setRateDate(data.date ?? null);
      setLastChecked(new Date().toISOString());
    } catch (error) {
      setRateError(error instanceof Error ? error.message : "Could not refresh exchange rates.");
    } finally {
      setLoading(false);
    }
  }, [currency]);

  useEffect(() => {
    void refreshRates();
    const interval = window.setInterval(() => void refreshRates(), 12 * 60 * 60 * 1000);
    const onVisible = () => { if (document.visibilityState === "visible") void refreshRates(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refreshRates]);

  const yearlyCosts = useMemo(() => Object.values(costs).reduce((sum, value) => sum + Math.max(0, Number(value) || 0), 0), [costs]);
  const yearlyFunding = Math.max(0, Number(funding) || 0);
  const netYearly = Math.max(0, yearlyCosts - yearlyFunding);
  const totalProgramCost = durationYears ? netYearly * durationYears : null;
  const rate = currency === convertTo ? 1 : rates[convertTo];
  const convertedYearly = rate && Number.isFinite(rate) ? netYearly * rate : null;
  const convertedProgram = totalProgramCost !== null && rate && Number.isFinite(rate) ? totalProgramCost * rate : null;
  const formatter = (code: string) => new Intl.NumberFormat(undefined, { style: "currency", currency: code, maximumFractionDigits: 0 });
  const dateLabel = rateDate ? new Date(rateDate).toLocaleDateString() : "not available";
  const checkedLabel = lastChecked ? new Date(lastChecked).toLocaleString() : "not checked yet";
  const largestCost = Object.entries(costs).map(([key, value]) => [key, Number(value) || 0] as const).sort((a, b) => b[1] - a[1])[0];
  const costLabels: Record<string, string> = { tuition: "Tuition", accommodation: "Accommodation", living: "Food & daily living", travel: "Travel", insurance: "Insurance", other: "Other expenses" };

  function chooseUniversity(slug: string) {
    const next = universities.find((item) => item.slug === slug);
    setSelectedUniversity(slug);
    setSelectedProgram(next?.programs[0]?.id ?? "");
    setCosts((current) => ({ ...current, tuition: "" }));
  }

  function chooseProgram(id: string) {
    const next = university?.programs.find((item) => item.id === id) as UniversityProgram | undefined;
    setSelectedProgram(id);
    const tuition = next?.source.verificationStatus === "verified" && next.source.sourceUrl
      ? parseTuition(next.annualTuition)
      : null;
    setCosts((current) => ({ ...current, tuition: tuition ? String(tuition.amount) : "" }));
    if (tuition) setCurrency(tuition.currency);
  }

  return (
    <section className={`${styles.calculator} ${compact ? styles.compact : ""}`} aria-label="Intelligent study budget planner">
      <div className={styles.heading}>
        <div className={styles.icon}><Calculator size={19} /></div>
        <div>
          <p className={styles.eyebrow}>SMART FINANCIAL PLANNING</p>
          <h2>Intelligent study budget</h2>
          <p className={styles.subheading}>Choose a university and programme to prefill verified tuition where available, then build your full study-cost plan.</p>
        </div>
      </div>

      <div className={styles.smartSelectors}>
        <label>University
          <select value={selectedUniversity} onChange={(event) => chooseUniversity(event.target.value)} disabled={universityLoading || universities.length === 0}>
            <option value="">{universityLoading ? "Loading universities…" : "Select a university"}</option>
            {universities.map((item) => <option value={item.slug} key={item.slug}>{item.name} · {item.country ?? "Country unavailable"}</option>)}
          </select>
        </label>
        <label>Programme
          <select value={selectedProgram} onChange={(event) => chooseProgram(event.target.value)} disabled={!university?.programs.length}>
            <option value="">Select a programme</option>
            {university?.programs.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}
          </select>
        </label>
      </div>
      {universityError && <p className={styles.error}>{universityError}</p>}
      {program && (
        <div className={styles.dataNotice}>
          <Sparkles size={16} />
          <span>
            {verifiedTuition
              ? `Tuition prefilled from a verified programme record. Source: ${program.source.sourceTitle}.`
              : `No verified tuition figure is available for this programme yet. Enter the amount from the university's official fee page; AdmitOS will not guess it.`}
            {program.source.sourceUrl && <> <a href={program.source.sourceUrl} target="_blank" rel="noreferrer">View fee source</a></>}
            {durationYears ? ` Estimated duration: ${durationYears} years.` : " Duration needs confirmation for a full-course estimate."}
          </span>
        </div>
      )}

      <div className={styles.controls}>
        <label>Budget currency
          <select value={currency} onChange={(event) => setCurrency(event.target.value)}>
            {CURRENCIES.map(([code, name]) => <option value={code} key={code}>{code} · {name}</option>)}
          </select>
        </label>
        <label>Convert totals to
          <select value={convertTo} onChange={(event) => setConvertTo(event.target.value)}>
            {CURRENCIES.map(([code, name]) => <option value={code} key={code}>{code} · {name}</option>)}
          </select>
        </label>
      </div>
      <div className={styles.costGrid}>
        {([
          ["tuition", "Tuition fees / year"],
          ["accommodation", "Accommodation / year"],
          ["living", "Food & daily living / year"],
          ["travel", "Travel / year"],
          ["insurance", "Insurance / year"],
          ["other", "Other expenses / year"],
        ] as const).map(([key, label]) => (
          <label key={key}>{label}
            <div className={styles.amountInput}>
              <span>{currency}</span>
              <input type="number" min="0" step="any" inputMode="decimal" placeholder="0" value={costs[key]} onChange={(event) => setCosts((current) => ({ ...current, [key]: event.target.value }))} />
            </div>
          </label>
        ))}
        <label>Scholarship / funding per year
          <div className={styles.amountInput}>
            <span>{currency}</span>
            <input type="number" min="0" step="any" inputMode="decimal" placeholder="0" value={funding} onChange={(event) => setFunding(event.target.value)} />
          </div>
        </label>
      </div>

      <div className={styles.smartSummary}>
        <div><span>Estimated net cost / year</span><strong>{formatter(currency).format(netYearly)}</strong></div>
        <div><span>Estimated full programme</span><strong>{totalProgramCost === null ? "Add duration" : formatter(currency).format(totalProgramCost)}</strong></div>
        <div><span>Monthly saving target</span><strong>{formatter(currency).format(netYearly / 12)}</strong></div>
        {convertTo !== currency && <p><ArrowLeftRight size={14} /> Converted yearly: {convertedYearly === null || loading ? "Updating…" : formatter(convertTo).format(convertedYearly)}{totalProgramCost !== null ? ` · Full programme: ${convertedProgram === null || loading ? "Updating…" : formatter(convertTo).format(convertedProgram)}` : ""}</p>}
      </div>
      <div className={styles.totalPanel}>
        <div>
          <span className={styles.totalLabel}>Total estimated annual expenses before funding</span>
          <strong>{formatter(currency).format(yearlyCosts)}</strong>
          {largestCost && largestCost[1] > 0 && <span className={styles.converted}>Largest cost: {costLabels[largestCost[0]]}</span>}
        </div>
        <button type="button" onClick={() => void refreshRates()} disabled={loading} aria-label="Refresh exchange rates">
          <RefreshCw size={15} className={loading ? styles.spinning : ""} /> {loading ? "Updating" : "Refresh rates"}
        </button>
      </div>
      <div className={styles.rateMeta}>
        {rateError ? <span className={styles.error}>{rateError}</span> : <span>Reference rate date: {dateLabel} · checked: {checkedLabel}</span>}
        <span>Rates refresh automatically every 12 hours while this calculator is open. These are reference rates, not guaranteed bank/card rates.</span>
        <span>Tuition is prefilled only when the selected programme has a verified source and a readable currency/amount. Living costs remain editable estimates.</span>
        <a href="https://frankfurter.dev/" target="_blank" rel="noreferrer">Exchange-rate source: Frankfurter</a>
      </div>
    </section>
  );
}
