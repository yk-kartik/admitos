"use client";

import { ArrowLeftRight, Calculator, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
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

export function BudgetCalculator({ compact = false }: Props) {
  const [currency, setCurrency] = useState("INR");
  const [convertTo, setConvertTo] = useState("GBP");
  const [costs, setCosts] = useState({ tuition: "", accommodation: "", living: "", travel: "", insurance: "", other: "" });
  const [rates, setRates] = useState<Record<string, number>>({});
  const [rateDate, setRateDate] = useState<string | null>(null);
  const [lastChecked, setLastChecked] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [rateError, setRateError] = useState("");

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
    const onVisible = () => {
      if (document.visibilityState === "visible") void refreshRates();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refreshRates]);

  const total = useMemo(() => Object.values(costs).reduce((sum, value) => sum + (Number(value) || 0), 0), [costs]);
  const rate = currency === convertTo ? 1 : rates[convertTo];
  const converted = rate && Number.isFinite(rate) ? total * rate : null;
  const formatter = (code: string) => new Intl.NumberFormat(undefined, { style: "currency", currency: code, maximumFractionDigits: 0 });
  const dateLabel = rateDate ? new Date(rateDate).toLocaleDateString() : "not available";
  const checkedLabel = lastChecked ? new Date(lastChecked).toLocaleString() : "not checked yet";

  return (
    <section className={`${styles.calculator} ${compact ? styles.compact : ""}`} aria-label="Study budget calculator">
      <div className={styles.heading}>
        <div className={styles.icon}><Calculator size={19} /></div>
        <div>
          <p className={styles.eyebrow}>PLAN YOUR STUDY COSTS</p>
          <h2>Study budget calculator</h2>
          <p className={styles.subheading}>Estimate your yearly cost in your preferred currency.</p>
        </div>
      </div>
      <div className={styles.controls}>
        <label>Budget currency
          <select value={currency} onChange={(event) => setCurrency(event.target.value)}>
            {CURRENCIES.map(([code, name]) => <option value={code} key={code}>{code} · {name}</option>)}
          </select>
        </label>
        <label>Convert total to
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
      </div>
      <div className={styles.totalPanel}>
        <div>
          <span className={styles.totalLabel}>Estimated yearly budget</span>
          <strong>{formatter(currency).format(total)}</strong>
          {convertTo !== currency && (
            <span className={styles.converted}>
              <ArrowLeftRight size={14} /> {converted === null || loading ? "Converting…" : formatter(convertTo).format(converted)}
            </span>
          )}
        </div>
        <button type="button" onClick={() => void refreshRates()} disabled={loading} aria-label="Refresh exchange rates">
          <RefreshCw size={15} className={loading ? styles.spinning : ""} /> {loading ? "Updating" : "Refresh rates"}
        </button>
      </div>
      <div className={styles.rateMeta}>
        {rateError ? <span className={styles.error}>{rateError}</span> : <span>Reference rate date: {dateLabel} · checked: {checkedLabel}</span>}
        <span>Rates refresh automatically every 12 hours while this calculator is open. Reference rates may differ from bank/card rates and provider publication times.</span>
        <a href="https://frankfurter.dev/" target="_blank" rel="noreferrer">Exchange-rate source: Frankfurter</a>
      </div>
    </section>
  );
}
