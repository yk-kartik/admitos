"use client";

import { Heart } from "lucide-react";
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";

type MagneticButtonProps = {
  children: ReactNode;
  className?: string;
  type?: "button" | "submit";
  disabled?: boolean;
  onClick?: () => void;
  label?: string;
};

export function MagneticButton({ children, className = "", type = "button", disabled, onClick, label }: MagneticButtonProps) {
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [labelOffset, setLabelOffset] = useState({ x: 0, y: 0 });
  return (
    <button
      type={type}
      className={`magnetic-cta ${className}`}
      disabled={disabled}
      aria-label={label}
      onClick={onClick}
      onPointerMove={(event) => {
        if (event.pointerType !== "mouse" || disabled) return;
        const rect = event.currentTarget.getBoundingClientRect();
        const x = (event.clientX - rect.left - rect.width / 2) / rect.width;
        const y = (event.clientY - rect.top - rect.height / 2) / rect.height;
        setOffset({ x: x * 5, y: y * 4 });
        setLabelOffset({ x: x * 8, y: y * 6 });
      }}
      onPointerLeave={() => { setOffset({ x: 0, y: 0 }); setLabelOffset({ x: 0, y: 0 }); }}
      style={{ "--magnetic-x": `${offset.x}px`, "--magnetic-y": `${offset.y}px`, "--label-x": `${labelOffset.x}px`, "--label-y": `${labelOffset.y}px` } as CSSProperties}
    >
      <span className="magnetic-cta-label">{children}</span>
    </button>
  );
}

type LiquidHeartButtonProps = {
  pressed: boolean;
  count?: number;
  onPress: () => void | Promise<void>;
  label?: string;
};

export function LiquidHeartButton({ pressed, count, onPress, label = "Like this post" }: LiquidHeartButtonProps) {
  return (
    <button
      type="button"
      className={`liquid-heart-button${pressed ? " is-liked" : ""}`}
      aria-pressed={pressed}
      aria-label={`${pressed ? "Unlike" : label}${typeof count === "number" ? `, ${count} reactions` : ""}`}
      onClick={() => void onPress()}
    >
      <span className="liquid-heart-icon" aria-hidden="true">
        <Heart className="heart-outline" size={15} />
        <Heart className="heart-fill" size={15} fill="currentColor" />
      </span>
      <span>{pressed ? "Liked" : "Like"}{typeof count === "number" ? ` · ${count}` : ""}</span>
    </button>
  );
}

type HoldToConfirmButtonProps = {
  children: ReactNode;
  confirmLabel?: string;
  className?: string;
  duration?: number;
  onConfirm: () => void | Promise<void>;
  disabled?: boolean;
  label: string;
};

export function HoldToConfirmButton({
  children,
  confirmLabel = "Hold to confirm",
  className = "",
  duration = 900,
  onConfirm,
  disabled,
  label,
}: HoldToConfirmButtonProps) {
  const [progress, setProgress] = useState(0);
  const [holding, setHolding] = useState(false);
  const [message, setMessage] = useState("");
  const statusId = useId();
  const startedAt = useRef<number | null>(null);
  const interval = useRef<ReturnType<typeof setInterval> | null>(null);
  const resetTimer = useRef<number | null>(null);
  const completed = useRef(false);

  function stop() {
    setHolding(false);
    startedAt.current = null;
    if (interval.current) clearInterval(interval.current);
    interval.current = null;
    if (!completed.current) {
      setProgress(0);
      setMessage("Confirmation cancelled. Nothing was deleted.");
    }
  }

  function begin() {
    if (disabled || holding || completed.current) return;
    setMessage("");
    setHolding(true);
    startedAt.current = Date.now();
    interval.current = setInterval(() => {
      if (startedAt.current === null) return;
      const next = Math.min(100, ((Date.now() - startedAt.current) / duration) * 100);
      setProgress(next);
      if (next >= 100 && !completed.current) {
        completed.current = true;
        if (interval.current) clearInterval(interval.current);
        interval.current = null;
        setHolding(false);
        setMessage("Confirmed.");
        void Promise.resolve(onConfirm()).finally(() => {
          resetTimer.current = window.setTimeout(() => { completed.current = false; setProgress(0); resetTimer.current = null; }, 700);
        });
      }
    }, 16);
  }

  useEffect(() => () => {
    if (interval.current) clearInterval(interval.current);
    if (resetTimer.current) clearTimeout(resetTimer.current);
  }, []);

  return (
    <span className="hold-confirm-wrap">
      <button
        type="button"
        className={`hold-confirm-button ${className}`}
        aria-label={label}
        aria-describedby={statusId}
        disabled={disabled}
        onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); begin(); }}
        onPointerUp={stop}
        onPointerCancel={stop}
        onLostPointerCapture={stop}
        onKeyDown={(event) => {
          if ((event.key === " " || event.key === "Enter") && !event.repeat) { event.preventDefault(); begin(); }
        }}
        onKeyUp={(event) => { if (event.key === " " || event.key === "Enter") stop(); }}
        onBlur={stop}
        style={{ "--hold-progress": `${progress}%` } as CSSProperties}
      >
        <span className="hold-confirm-fill" aria-hidden="true" />
        <span className="hold-confirm-copy">{holding ? confirmLabel : children}</span>
      </button>
      <span className="hold-confirm-status" id={statusId} role="status">{message}</span>
    </span>
  );
}

type ElasticTabItem = { id: string; label: string; detail?: string };

export function ElasticTabs({
  items,
  selectedId,
  onSelect,
  label,
  className = "",
  roleType = "tablist",
}: {
  items: ElasticTabItem[];
  selectedId: string;
  onSelect: (id: string) => void;
  label: string;
  className?: string;
  roleType?: "tablist" | "group";
}) {
  const root = useRef<HTMLDivElement>(null);
  const [indicator, setIndicator] = useState({ left: 0, width: 0, visible: false });
  useEffect(() => {
    const update = () => {
      const active = Array.from(root.current?.querySelectorAll<HTMLButtonElement>("[data-tab-id]") ?? []).find((button) => button.dataset.tabId === selectedId);
      if (active) setIndicator({ left: active.offsetLeft, width: active.offsetWidth, visible: true });
    };
    update();
    const observer = typeof ResizeObserver !== "undefined" && root.current ? new ResizeObserver(update) : null;
    if (root.current && observer) observer.observe(root.current);
    window.addEventListener("resize", update);
    return () => { observer?.disconnect(); window.removeEventListener("resize", update); };
  }, [selectedId, items.length]);

  return (
    <div ref={root} className={`elastic-tabs ${className}`} role={roleType} aria-label={label}>
      <span className="elastic-tab-indicator" aria-hidden="true" style={{ transform: `translateX(${indicator.left}px)`, width: indicator.width, opacity: indicator.visible ? 1 : 0 }} />
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          role={roleType === "tablist" ? "tab" : undefined}
          data-tab-id={item.id}
          aria-selected={roleType === "tablist" ? selectedId === item.id : undefined}
          aria-pressed={roleType === "group" ? selectedId === item.id : undefined}
          className={selectedId === item.id ? "elastic-tab is-active" : "elastic-tab"}
          onClick={() => onSelect(item.id)}
        >
          <span>{item.label}</span>
          {item.detail ? <small>{item.detail}</small> : null}
        </button>
      ))}
    </div>
  );
}

export function OriginAwareMenu({
  trigger,
  children,
  label,
}: {
  trigger: ReactNode;
  children: ReactNode;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const [origin, setOrigin] = useState("50% 0%");
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    const onPointer = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("pointerdown", onPointer); };
  }, [open]);
  return (
    <div className="origin-menu" ref={root}>
      <button
        type="button"
        className="origin-menu-trigger"
        aria-expanded={open}
        aria-haspopup="menu"
        onPointerDown={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          setOrigin(`${event.clientX - rect.left}px ${event.clientY - rect.top}px`);
        }}
        onClick={() => setOpen((value) => !value)}
      >
        {trigger}
      </button>
      {open ? <div className="origin-menu-panel" role="menu" aria-label={label} style={{ transformOrigin: origin }}>{children}</div> : null}
    </div>
  );
}

export function VelocityTiltCard({ children, className = "" }: { children: ReactNode; className?: string }) {
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const previous = useRef<{ x: number; y: number; time: number } | null>(null);
  return (
    <div
      className={`velocity-tilt-card ${className}`}
      onPointerDown={(event) => { previous.current = { x: event.clientX, y: event.clientY, time: Date.now() }; }}
      onPointerMove={(event) => {
        if (!previous.current || event.buttons === 0) return;
        const now = Date.now();
        const dx = event.clientX - previous.current.x;
        const dy = event.clientY - previous.current.y;
        const speed = Math.min(1, Math.hypot(dx, dy) / Math.max(1, now - previous.current.time) / 1.8);
        setTilt({ x: Math.max(-5, Math.min(5, dy * speed * .45)), y: Math.max(-6, Math.min(6, dx * speed * .5)) });
        previous.current = { x: event.clientX, y: event.clientY, time: now };
      }}
      onPointerUp={() => { previous.current = null; setTilt({ x: 0, y: 0 }); }}
      onPointerCancel={() => { previous.current = null; setTilt({ x: 0, y: 0 }); }}
      style={{ transform: `perspective(900px) rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)` }}
    >
      {children}
    </div>
  );
}
