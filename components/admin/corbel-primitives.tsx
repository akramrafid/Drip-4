"use client";

import * as React from "react";
import {
  animate,
  motion,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useTransform,
} from "motion/react";
import { Info } from "lucide-react";
import { formatMoneyMinor } from "@/lib/domain/money";

export type CorbelAdminPalette = "mono" | "pastel" | "ocean" | "sage";

export const CORBEL_PALETTES: { id: CorbelAdminPalette; label: string; sw: string[] }[] = [
  { id: "mono", label: "Mono", sw: ["#121212", "#ffffff", "#e4e4e0", "#a3a39e"] },
  { id: "pastel", label: "Pastel", sw: ["#a9d2f1", "#a7e1ca", "#f1e08f", "#f6b4a3"] },
  { id: "ocean", label: "Ocean", sw: ["#173f5f", "#9fcbef", "#9fdce0", "#8fc6d6"] },
  { id: "sage", label: "Sage", sw: ["#234a3a", "#bfe0c4", "#ece2a8", "#e9c9a7"] },
];

export const CB_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];
export const CB_IN_OUT: [number, number, number, number] = [0.65, 0, 0.35, 1];
export const CB_BACK: [number, number, number, number] = [0.22, 1, 0.36, 1];

const fillY = (v: number, max: number) =>
  max <= 0 ? 100 : (1 - Math.min(1, Math.max(0, v) / max)) * 100;

export function CorbelCount({
  value,
  format,
  duration = 1.05,
  delay = 0,
  className,
}: {
  value: number;
  format: (n: number) => string;
  duration?: number;
  delay?: number;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const mv = useMotionValue(0);
  const text = useTransform(mv, (v) => format(v));
  React.useEffect(() => {
    if (reduce) {
      mv.set(value);
      return;
    }
    const c = animate(mv, value, { duration, delay, ease: [0.33, 1, 0.68, 1] });
    return () => c.stop();
  }, [value, duration, delay, reduce, mv]);
  return <motion.span className={className}>{text}</motion.span>;
}

export function CorbelInfoDot({ text }: { text: string }) {
  return (
    <span
      className="cb-faint inline-grid place-items-center rounded-full"
      tabIndex={0}
      role="note"
      aria-label={text}
      title={text}
    >
      <Info size={13} aria-hidden="true" />
    </span>
  );
}

export function CorbelRiseTitle({ text }: { text: string }) {
  const words = text.split(" ");
  let n = 0;
  return (
    <h1
      aria-label={text}
      className="text-[26px] font-semibold leading-[1.06] tracking-[-0.025em] lg:text-[clamp(26px,2.2vw,36px)]"
    >
      {words.map((w, wi) => (
        <span key={`${text}-${wi}`} aria-hidden="true">
          <span className="inline-block overflow-hidden pb-[0.08em] align-top -mb-[0.08em]">
            {[...w].map((c, ci) => {
              const d = n++ * 0.016;
              return (
                <motion.span
                  key={ci}
                  className="inline-block"
                  initial={{ y: "110%" }}
                  animate={{ y: 0 }}
                  transition={{ duration: 0.72, ease: CB_EXPO, delay: d }}
                >
                  {c}
                </motion.span>
              );
            })}
          </span>
          {wi < words.length - 1 ? " " : null}
        </span>
      ))}
    </h1>
  );
}

export function CorbelLand({
  i = 0,
  className = "",
  children,
  label,
}: {
  i?: number;
  className?: string;
  children: React.ReactNode;
  label?: string;
}) {
  return (
    <motion.section
      aria-label={label}
      className={className}
      initial={{ opacity: 0, y: 20, scale: 0.99 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.72, ease: CB_EXPO, delay: 0.04 + i * 0.06 }}
    >
      {children}
    </motion.section>
  );
}

export function CorbelSegmented<T extends string>({
  items,
  value,
  onChange,
  label,
  small = false,
}: {
  items: { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  small?: boolean;
}) {
  const i = Math.max(
    0,
    items.findIndex((x) => x.id === value),
  );
  return (
    <div
      role="group"
      aria-label={label}
      className="cb-well relative inline-grid auto-cols-fr grid-flow-col rounded-full p-[3px]"
    >
      <span
        className="pointer-events-none absolute inset-y-[3px] left-[3px]"
        style={{ width: `calc((100% - 6px) / ${items.length})` }}
        aria-hidden="true"
      >
        <motion.span
          className="block h-full rounded-full bg-[var(--cb-glass-3)] shadow-[0_2px_8px_rgba(20,40,56,.12)] [.cb-admin[data-admin-theme=obsidian]_&]:bg-white/15"
          initial={false}
          animate={{ x: `${i * 100}%` }}
          transition={{ duration: 0.45, ease: CB_EXPO }}
        />
      </span>
      {items.map((it) => {
        const on = it.id === value;
        return (
          <button
            key={it.id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(it.id)}
            className={`relative z-[1] inline-flex items-center justify-center whitespace-nowrap rounded-full font-semibold transition-colors ${small ? "h-7 px-3 text-xs" : "h-8 px-3.5 text-[12.5px]"} ${on ? "" : "cb-muted hover:text-[var(--cb-text)]"}`}
          >
            {it.label}
          </button>
        );
      })}
    </div>
  );
}

export interface CorbelPillTabItem<T extends string> {
  id: T;
  label: string;
  count?: number;
  trail?: React.ReactNode;
  current?: boolean;
  attrs?: React.ButtonHTMLAttributes<HTMLButtonElement>;
}

export function CorbelPillTabs<T extends string>({
  items,
  value,
  onSelect,
  label,
}: {
  items: CorbelPillTabItem<T>[];
  value: T | null;
  onSelect: (v: T) => void;
  label: string;
}) {
  const track = React.useRef<HTMLDivElement>(null);
  const l = useMotionValue(0);
  const r = useMotionValue(0);
  const t = useMotionValue(0);
  const b = useMotionValue(0);
  const op = useMotionValue(0);
  const clip = useTransform(
    [l, r, t, b],
    ([a, c, d, e]) => `inset(${d}px ${c}px ${e}px ${a}px round 999px)`,
  );
  const prev = React.useRef<[number, number] | null>(null);
  const reduce = useReducedMotion();

  const place = React.useCallback(
    (animated: boolean) => {
      const box = track.current;
      if (!box) return;
      const el = value ? box.querySelector<HTMLElement>(`[data-tab="${value}"]`) : null;
      if (!el || !el.offsetWidth) {
        animate(op, 0, { duration: 0.2 });
        prev.current = null;
        return;
      }
      const W = box.scrollWidth;
      const H = box.offsetHeight;
      const L0 = el.offsetLeft;
      const R0 = W - (el.offsetLeft + el.offsetWidth);
      t.set(el.offsetTop);
      b.set(H - (el.offsetTop + el.offsetHeight));
      const p = prev.current;
      prev.current = [L0, R0];
      if (!animated || reduce || !p) {
        l.set(L0);
        r.set(R0);
        animate(op, 1, { duration: p || !animated ? 0 : 0.22 });
        return;
      }
      animate(op, 1, { duration: 0.2 });
      const right = L0 > p[0];
      animate(l, L0, {
        duration: right ? 0.5 : 0.34,
        ease: right ? CB_IN_OUT : CB_BACK,
      });
      animate(r, R0, {
        duration: right ? 0.34 : 0.5,
        ease: right ? CB_BACK : CB_IN_OUT,
      });
    },
    [value, reduce, l, r, t, b, op],
  );

  React.useLayoutEffect(() => {
    place(true);
  }, [place, items.length]);

  React.useEffect(() => {
    const box = track.current;
    if (!box) return;
    const ro = new ResizeObserver(() => place(false));
    ro.observe(box);
    return () => ro.disconnect();
  }, [place]);

  const renderRow = (copy: boolean) =>
    items.map((it) => {
      const on = it.id === value;
      const inner = (
        <>
          {it.label}
          {typeof it.count === "number" && it.count > 0 ? (
            <span
              className={`min-w-5 rounded-full px-1.5 text-center text-[11px] font-bold leading-4 ${copy ? "bg-white/20 [.cb-admin[data-admin-theme=obsidian]_&]:bg-black/15" : "cb-well"}`}
            >
              {it.count}
            </span>
          ) : null}
          {it.trail}
        </>
      );
      const cls =
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-4 py-2 text-[13px] font-semibold";
      return copy ? (
        <span key={it.id} className={cls}>
          {inner}
        </span>
      ) : (
        <button
          key={it.id}
          type="button"
          data-tab={it.id}
          aria-current={(it.current ?? on) ? "page" : undefined}
          {...it.attrs}
          onClick={() => onSelect(it.id)}
          className={`${cls} relative z-[1] transition-colors ${on ? "" : "hover:bg-[var(--cb-well)]"}`}
        >
          {inner}
        </button>
      );
    });

  return (
    <nav
      aria-label={label}
      className="cb-noscroll min-w-0 max-w-full overflow-x-auto rounded-full bg-[var(--cb-glass)] shadow-[inset_0_0_0_1px_var(--cb-rim)] backdrop-blur-md"
    >
      <div ref={track} className="relative flex w-max gap-0.5 p-1">
        {renderRow(false)}
        <motion.span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[2] flex gap-0.5 bg-[var(--cb-pill)] p-1 text-[var(--cb-on-pill)]"
          style={{ clipPath: clip, opacity: op }}
        >
          {renderRow(true)}
        </motion.span>
      </div>
    </nav>
  );
}

export function CorbelMiniBars({ values, delay = 0.3 }: { values: number[]; delay?: number }) {
  const safe = values.length > 0 ? values : [0, 0, 0];
  const max = Math.max(...safe, 1);
  return (
    <span className="flex h-[40px] items-stretch gap-[5px]">
      {safe.map((v, i) => {
        const heightPct = v > 0 ? Math.max(18, (v / max) * 94) : 14;
        return (
          <span key={i} className="cb-well relative w-[13px] overflow-hidden rounded-[5px]">
            <motion.span
              className="absolute inset-0 rounded-[5px]"
              style={{
                background: i === safe.length - 1 ? "var(--cb-primary)" : "var(--cb-c2)",
                opacity: v > 0 ? 1 : 0.35,
              }}
              initial={{ y: "100%" }}
              animate={{ y: `${100 - heightPct}%` }}
              transition={{ duration: 0.9, ease: CB_EXPO, delay: delay + i * 0.08 }}
            />
          </span>
        );
      })}
    </span>
  );
}

export function CorbelSpark({ values, delay = 0.3 }: { values: number[]; delay?: number }) {
  const id = React.useId().replace(/:/g, "");
  const pts = values.length >= 2 ? values : [0, 0, 0, 0, 0, 0];
  const max = Math.max(...pts, 1);
  const lo = Math.min(...pts);
  const span = Math.max(1, max - lo);
  const xy = pts.map(
    (v, i) => [4 + (i * 76) / Math.max(1, pts.length - 1), 33 - ((v - lo) / span) * 26] as const,
  );
  const line = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const end = xy[xy.length - 1] ?? [80, 28];
  return (
    <svg viewBox="0 0 84 40" className="h-10 w-[84px] overflow-visible">
      <defs>
        <linearGradient id={`${id}g`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" style={{ stopColor: "var(--cb-c1)", stopOpacity: 0.25 }} />
          <stop offset="1" style={{ stopColor: "var(--cb-c1)", stopOpacity: 0 }} />
        </linearGradient>
      </defs>
      <motion.path
        d={`${line} L80 40 L4 40 Z`}
        fill={`url(#${id}g)`}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.7, delay: delay + 0.45 }}
      />
      <motion.path
        d={line}
        fill="none"
        stroke="var(--cb-c1)"
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 1.1, ease: CB_IN_OUT, delay }}
      />
      <motion.circle
        cx={end[0]}
        cy={end[1]}
        r={3.2}
        fill="var(--cb-surface)"
        stroke="var(--cb-c1)"
        strokeWidth={2.2}
        initial={{ scale: 0 }}
        animate={{ scale: 1 }}
        transition={{ duration: 0.45, ease: CB_BACK, delay: delay + 0.9 }}
      />
    </svg>
  );
}

export function CorbelMiniRing({ share, delay = 0.3 }: { share: number; delay?: number }) {
  const clamped = Math.max(0, Math.min(1, share));
  return (
    <span className="relative h-[46px] w-[46px]">
      <svg viewBox="0 0 44 44" className="h-full w-full -rotate-90">
        <circle cx="22" cy="22" r="17" fill="none" strokeWidth={5} stroke="var(--cb-well)" />
        <motion.circle
          cx="22"
          cy="22"
          r="17"
          fill="none"
          strokeWidth={5}
          stroke="var(--cb-c3)"
          strokeLinecap="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: clamped }}
          transition={{ duration: 1.2, ease: CB_IN_OUT, delay }}
        />
      </svg>
      <b className="absolute inset-0 grid place-items-center text-[11px] font-semibold">
        <CorbelCount
          value={clamped * 100}
          format={(n) => `${Math.round(n)}%`}
          duration={1.1}
          delay={delay}
        />
      </b>
    </span>
  );
}

export function CorbelEqualiser({ values, delay = 0.3 }: { values: number[]; delay?: number }) {
  const safe = values.length > 0 ? values : [0.3, 0.5, 0.4, 0.6, 0.7, 0.8];
  const max = Math.max(...safe, 1);
  return (
    <span className="flex h-[40px] items-stretch gap-[3px]">
      {safe.slice(0, 8).map((v, i) => (
        <span key={i} className="cb-well relative w-[6px] overflow-hidden rounded-[3px]">
          <motion.span
            className="absolute inset-0 rounded-[3px]"
            style={{ background: i === safe.length - 1 ? "var(--cb-primary)" : "var(--cb-c2)" }}
            initial={{ y: "100%" }}
            animate={{ y: `${Math.min(82, fillY(v, max))}%` }}
            transition={{ duration: 0.85, ease: CB_EXPO, delay: delay + i * 0.04 }}
          />
        </span>
      ))}
    </span>
  );
}

const GAUGE_TICKS = 31;
const GAUGE_ARC = "M30 125 A90 90 0 0 1 210 125";
const GAUGE_TICK_LINES = Array.from({ length: GAUGE_TICKS }, (_, i) => {
  const a = Math.PI - (i / (GAUGE_TICKS - 1)) * Math.PI;
  const r1 = 104;
  const r2 = i % 5 === 0 ? 113 : 109;
  return {
    x1: 120 + r1 * Math.cos(a),
    y1: 125 - r1 * Math.sin(a),
    x2: 120 + r2 * Math.cos(a),
    y2: 125 - r2 * Math.sin(a),
  };
});

export function CorbelGauge({
  score,
  badgeText,
  caption = "of 100 readiness",
}: {
  score: number;
  badgeText?: string;
  caption?: string;
}) {
  const id = React.useId().replace(/:/g, "");
  const reduce = useReducedMotion();
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const v = useMotionValue(0);
  const first = React.useRef(true);

  React.useEffect(() => {
    if (reduce) {
      v.set(clamped);
      return;
    }
    const c = animate(v, clamped, {
      duration: 1.4,
      delay: first.current ? 0.35 : 0,
      ease: CB_IN_OUT,
    });
    first.current = false;
    return () => c.stop();
  }, [clamped, reduce, v]);

  const len = useTransform(v, (x) => x / 100);
  const kx = useTransform(v, (x) => 120 + 90 * Math.cos(Math.PI - (x / 100) * Math.PI));
  const ky = useTransform(v, (x) => 125 - 90 * Math.sin(Math.PI - (x / 100) * Math.PI));
  const txt = useTransform(v, (x) => String(Math.round(x)));
  const [lit, setLit] = React.useState(-1);

  useMotionValueEvent(v, "change", (x) => {
    const n = x > 0.5 ? Math.round((x / 100) * (GAUGE_TICKS - 1)) : -1;
    setLit((p) => (p === n ? p : n));
  });

  return (
    <div className="relative mx-auto mt-1 w-full max-w-[270px]">
      <svg
        viewBox="0 0 240 136"
        className="block h-auto w-full overflow-visible"
        role="img"
        aria-label={`Store readiness score ${clamped} of 100`}
      >
        <defs>
          <linearGradient id={`${id}g`} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" style={{ stopColor: "var(--cb-c2)" }} />
            <stop offset=".55" style={{ stopColor: "var(--cb-c1)" }} />
            <stop offset="1" style={{ stopColor: "var(--cb-c4)" }} />
          </linearGradient>
        </defs>
        <g>
          {GAUGE_TICK_LINES.map((t, i) => (
            <line
              key={i}
              x1={t.x1}
              y1={t.y1}
              x2={t.x2}
              y2={t.y2}
              stroke="var(--cb-primary)"
              strokeWidth={2}
              strokeLinecap="round"
              style={{ opacity: i <= lit ? 0.88 : 0.16, transition: "opacity .25s" }}
            />
          ))}
        </g>
        <path
          d={GAUGE_ARC}
          fill="none"
          stroke="var(--cb-well)"
          strokeWidth={16}
          strokeLinecap="round"
        />
        <motion.path
          d={GAUGE_ARC}
          fill="none"
          stroke={`url(#${id}g)`}
          strokeWidth={16}
          strokeLinecap="round"
          style={{ pathLength: len }}
        />
        <motion.circle
          r={10}
          cx={kx}
          cy={ky}
          fill="var(--cb-surface)"
          stroke="var(--cb-primary)"
          strokeWidth={3}
        />
        <motion.circle r={4} cx={kx} cy={ky} fill="var(--cb-primary)" />
      </svg>
      <div className="absolute inset-x-0 bottom-0 grid justify-items-center gap-0.5">
        <p className="flex items-center gap-1.5">
          <motion.b className="text-[34px] font-semibold leading-none tracking-[-0.035em]">
            {txt}
          </motion.b>
          {badgeText && (
            <span className="inline-flex h-5 items-center rounded-full bg-[var(--cb-up-soft)] px-2 text-[11px] font-bold text-[var(--cb-up)]">
              {badgeText}
            </span>
          )}
        </p>
        <small className="cb-faint text-xs">{caption}</small>
      </div>
    </div>
  );
}

export interface RevenueSeriesPoint {
  date: string;
  label: string;
  orders: number;
  grossMinor: number;
  netMinor: number;
}

export function CorbelRevenueLensChart({
  series,
  rangeDays,
  onRangeChange,
}: {
  series: RevenueSeriesPoint[];
  rangeDays: 7 | 14 | 30;
  onRangeChange: (days: 7 | 14 | 30) => void;
}) {
  const count = Math.max(1, series.length);
  const [pinned, setPinned] = React.useState(count - 1);
  const [shown, setShown] = React.useState(count - 1);
  const [capKey, setCapKey] = React.useState(0);
  const colsRef = React.useRef<HTMLDivElement>(null);

  const safePinned = Math.min(pinned, Math.max(0, series.length - 1));
  const safeIdx = Math.min(shown, Math.max(0, series.length - 1));
  const active = series[safeIdx];
  const totalNetMinor = series.reduce((sum, d) => sum + d.netMinor, 0);
  const avgMinor = series.length > 0 ? totalNetMinor / series.length : 0;
  const maxMinor = Math.max(...series.map((d) => Math.max(d.netMinor, d.grossMinor)), 0);
  const ceiling = maxMinor > 0 ? Math.ceil(maxMinor / 100000) * 100000 : 100000;
  const H = 224;
  const activeVal = active?.netMinor ?? 0;
  const barTop = (H * fillY(activeVal, ceiling)) / 100;
  const tipY = Math.max(-8, Math.min(H - 96, barTop - 88));

  const nearest = (clientX: number) => {
    const box = colsRef.current?.getBoundingClientRect();
    if (!box || !box.width || series.length === 0) return safeIdx;
    return Math.max(
      0,
      Math.min(series.length - 1, Math.floor(((clientX - box.left) / box.width) * series.length)),
    );
  };

  const labelStep = series.length > 16 ? 5 : series.length > 10 ? 2 : 1;

  return (
    <>
      <header className="mb-4 flex min-h-8 flex-wrap items-center gap-x-3 gap-y-2">
        <h2 className="flex items-center gap-1.5 text-[15px] font-semibold">
          Revenue velocity{" "}
          <CorbelInfoDot text="Live daily net & gross BDT revenue from DRIP 4 orders." />
        </h2>
        <span className="cb-faint text-[12.5px] tabular-nums">
          {formatMoneyMinor(totalNetMinor)} net · last {rangeDays}d
        </span>
        <div className="ml-auto">
          <CorbelSegmented
            small
            label="Chart date range"
            items={[
              { id: "7", label: "7d" },
              { id: "14", label: "14d" },
              { id: "30", label: "30d" },
            ]}
            value={String(rangeDays)}
            onChange={(v) => {
              const nextDays = Number(v) as 7 | 14 | 30;
              onRangeChange(nextDays);
              setPinned(nextDays - 1);
              setShown(nextDays - 1);
            }}
          />
        </div>
      </header>

      <div className="relative pb-7">
        <div className="relative h-[224px]">
          {/* Horizontal dashed Y-axis scale */}
          <div className="absolute inset-0 flex flex-col justify-between" aria-hidden="true">
            {Array.from({ length: 5 }, (_, i) => {
              const tickMinor = ceiling * (1 - i / 4);
              return (
                <div key={i} className="relative h-0 pl-12">
                  <motion.i
                    className="block origin-left border-t border-dashed border-[var(--cb-line-2)]"
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: 0.9, ease: CB_EXPO, delay: 0.25 + i * 0.05 }}
                  />
                  <span className="cb-faint absolute -top-2 left-0 w-10 text-right text-[10.5px] tabular-nums">
                    {tickMinor < 100
                      ? "৳0"
                      : tickMinor >= 100000
                        ? `৳${(tickMinor / 100000).toFixed(tickMinor % 100000 === 0 ? 0 : 1)}k`
                        : formatMoneyMinor(tickMinor)}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Dashed average line when there is revenue */}
          {avgMinor > 0 && (
            <motion.div
              className="pointer-events-none absolute left-12 right-0 top-0 z-[2] h-0 border-t-[1.5px] border-dashed border-[var(--cb-c4)]"
              initial={{ opacity: 0, y: H }}
              animate={{ opacity: 1, y: H * (1 - Math.min(1, avgMinor / ceiling)) }}
              transition={{ duration: 0.85, ease: CB_EXPO, delay: 0.35 }}
              aria-hidden="true"
            >
              <span className="absolute -top-[21px] right-0 rounded-md bg-[var(--cb-sea-soft)] px-2 py-px text-[10.5px] font-semibold text-[var(--cb-sea)] tabular-nums">
                avg {formatMoneyMinor(avgMinor)}
              </span>
            </motion.div>
          )}

          {/* Bars + Travelling Corbel Lens */}
          <div
            ref={colsRef}
            role="group"
            aria-label={`Daily revenue for the last ${rangeDays} days`}
            className="absolute inset-y-0 left-12 right-0 grid"
            style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}
            onPointerMove={(e) => {
              if (e.pointerType === "mouse") {
                const idx = nearest(e.clientX);
                if (idx !== safeIdx) setShown(idx);
              }
            }}
            onPointerLeave={(e) => {
              if (e.pointerType === "mouse") setShown(safePinned);
            }}
            onClick={(e) => {
              const idx = nearest(e.clientX);
              setPinned(idx);
              setShown(idx);
              setCapKey((k) => k + 1);
            }}
          >
            {/* Travelling Lens Pill */}
            <motion.div
              className="pointer-events-none absolute inset-y-0 left-0 z-[1] flex justify-center"
              style={{ width: `calc(100% / ${count})` }}
              animate={{ x: `${safeIdx * 100}%`, opacity: 1 }}
              transition={{ duration: 0.45, ease: CB_EXPO }}
              aria-hidden="true"
            >
              <span className="relative h-full w-[min(28px,70%)] overflow-hidden rounded-full">
                <motion.span
                  className="cb-lens absolute inset-0 rounded-full"
                  initial={{ y: "100%" }}
                  animate={{ y: `${Math.min(93, fillY(activeVal, ceiling))}%` }}
                  transition={{ duration: 0.5, ease: CB_EXPO }}
                >
                  <motion.span
                    key={capKey}
                    className="absolute left-1/2 top-[6px] -ml-[4px] h-2 w-2 rounded-full bg-white shadow-[0_0_0_3px_rgba(255,255,255,.3)]"
                    initial={{ scale: capKey ? 1.7 : 1 }}
                    animate={{ scale: 1 }}
                    transition={{ duration: 0.5, ease: CB_BACK }}
                  />
                </motion.span>
              </span>
            </motion.div>

            {series.map((d, i) => {
              const showTick = i === 0 || i === series.length - 1 || i % labelStep === 0;
              return (
                <button
                  key={d.date}
                  type="button"
                  tabIndex={i === safePinned ? 0 : -1}
                  aria-label={`${d.label}: ${formatMoneyMinor(d.netMinor)} net, ${d.orders} orders`}
                  onFocus={() => setShown(i)}
                  onBlur={() => setShown(safePinned)}
                  className="relative flex h-full justify-center rounded-lg focus-visible:outline-offset-[-2px]"
                >
                  <span className="relative h-full w-[min(28px,70%)] overflow-hidden rounded-full">
                    <motion.span
                      className="cb-hatch absolute inset-0 rounded-full"
                      initial={{ y: "100%" }}
                      animate={{
                        y: `${d.netMinor > 0 ? Math.min(92, fillY(d.netMinor, ceiling)) : 95}%`,
                      }}
                      transition={{ duration: 0.75, ease: CB_EXPO, delay: Math.min(i, 12) * 0.025 }}
                    />
                  </span>
                  {showTick && (
                    <span
                      className={`absolute -bottom-[24px] whitespace-nowrap text-[10.5px] transition-colors ${i === safeIdx ? "font-semibold" : "cb-faint"}`}
                    >
                      {d.label}
                    </span>
                  )}
                </button>
              );
            })}

            {/* Riding Floating Tooltip */}
            {active && (
              <motion.div
                className="pointer-events-none absolute left-0 top-0 z-[3]"
                style={{ width: `calc(100% / ${count})` }}
                animate={{ x: `${safeIdx * 100}%`, y: tipY, opacity: 1 }}
                transition={{ duration: 0.45, ease: CB_EXPO }}
                aria-hidden="true"
              >
                <motion.div
                  className="cb-tip absolute left-1/2 top-0 min-w-[152px] rounded-xl px-3 py-2 text-xs"
                  animate={{ x: `-${10 + (safeIdx / Math.max(1, count - 1)) * 80}%` }}
                  transition={{ duration: 0.45, ease: CB_EXPO }}
                >
                  <p className="mb-1.5 font-semibold">{active.label}</p>
                  <dl className="m-0 grid gap-0.5 text-[11.5px]">
                    <div className="flex justify-between gap-4">
                      <dt className="opacity-70">Net</dt>
                      <dd className="m-0 font-semibold tabular-nums">
                        {formatMoneyMinor(active.netMinor)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="opacity-70">Orders</dt>
                      <dd className="m-0 font-semibold tabular-nums">{active.orders}</dd>
                    </div>
                  </dl>
                </motion.div>
              </motion.div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

export interface DonutSlice {
  label: string;
  value: number;
  sublabel?: string;
}

const DONUT_GAP = 1.6;

export function CorbelStockDonut({
  title,
  info,
  totalLabel,
  slices,
}: {
  title: string;
  info: string;
  totalLabel: string;
  slices: DonutSlice[];
}) {
  const [focus, setFocus] = React.useState(-1);
  const total = slices.reduce((sum, s) => sum + s.value, 0);
  const segs = React.useMemo(() => {
    return slices.reduce<{ start: number; len: number }[]>((list, s) => {
      const prev = list[list.length - 1];
      const start = prev ? prev.start + prev.len : 0;
      const len = total > 0 ? (s.value / total) * 100 : 0;
      list.push({ start, len });
      return list;
    }, []);
  }, [slices, total]);

  const topIdx = slices.reduce(
    (best, s, idx) => (s.value > (slices[best]?.value ?? 0) ? idx : best),
    0,
  );
  const activeIdx = focus < 0 ? topIdx : focus;
  const activeSlice = slices[activeIdx];
  const paletteVars = ["--cb-c1", "--cb-c2", "--cb-c3", "--cb-c4", "--cb-c5"];

  return (
    <>
      <header className="mb-3.5 flex min-h-8 items-center justify-between">
        <h2 className="flex items-center gap-1.5 text-[15px] font-semibold">
          {title} <CorbelInfoDot text={info} />
        </h2>
        <span className="cb-faint text-xs tabular-nums">{totalLabel}</span>
      </header>

      <div className="grid grid-cols-[minmax(0,1fr)_156px] items-center gap-4 max-sm:grid-cols-1">
        <ul className="m-0 grid list-none gap-0.5 p-0">
          {slices.map((part, i) => (
            <li key={part.label}>
              <button
                type="button"
                aria-pressed={focus === i}
                onPointerEnter={() => setFocus(i)}
                onPointerLeave={() => setFocus(-1)}
                onFocus={() => setFocus(i)}
                onBlur={() => setFocus(-1)}
                onClick={() => setFocus((f) => (f === i ? -1 : i))}
                className={`-ml-2 flex w-full items-center gap-2.5 rounded-[10px] px-2 py-1.5 text-left transition-[background-color,opacity] duration-200 hover:bg-[var(--cb-well)] ${focus >= 0 && focus !== i ? "opacity-40" : ""}`}
              >
                <i
                  className="h-2.5 w-2.5 flex-none rounded-[3px]"
                  style={{ background: `var(${paletteVars[i % paletteVars.length]})` }}
                />
                <span className="min-w-0 flex-1">
                  <span className="cb-muted block truncate text-[12.5px] font-medium">
                    {part.label}
                  </span>
                  {part.sublabel && (
                    <span className="cb-faint block text-[11px]">{part.sublabel}</span>
                  )}
                </span>
                <b className="text-[12.5px] font-semibold tabular-nums">{part.value}</b>
              </button>
            </li>
          ))}
        </ul>

        <div className="relative aspect-square w-[156px] max-sm:row-start-1 max-sm:justify-self-center">
          <svg
            viewBox="0 0 160 160"
            className="block h-full w-full overflow-visible"
            role="img"
            aria-label={`${title} breakdown`}
          >
            <circle cx="80" cy="80" r="60" fill="none" stroke="var(--cb-well)" strokeWidth={18} />
            {segs.map((s, i) => (
              <motion.circle
                key={slices[i]?.label ?? i}
                cx="80"
                cy="80"
                r="60"
                fill="none"
                strokeWidth={18}
                stroke={`var(${paletteVars[i % paletteVars.length]})`}
                className="cursor-pointer"
                onPointerEnter={() => setFocus(i)}
                onPointerLeave={() => setFocus(-1)}
                initial={{ pathLength: 0, rotate: -90 }}
                animate={{
                  pathLength: Math.max(0, s.len - DONUT_GAP) / 100,
                  rotate: -90 + (s.start + DONUT_GAP / 2) * 3.6,
                  opacity: focus < 0 || focus === i ? 1 : 0.3,
                  scale: focus === i ? 1.05 : 1,
                }}
                transition={{
                  pathLength: { duration: 0.95, ease: CB_IN_OUT, delay: 0.2 + i * 0.1 },
                  rotate: { duration: 0.95, ease: CB_IN_OUT, delay: 0.2 + i * 0.1 },
                  default: { duration: 0.35, ease: CB_BACK },
                }}
                style={{ originX: "50%", originY: "50%" }}
              />
            ))}
          </svg>
          <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
            <b className="text-[24px] font-semibold leading-none tracking-[-0.03em] tabular-nums">
              {total > 0 && activeSlice ? `${Math.round((activeSlice.value / total) * 100)}%` : "0%"}
            </b>
            <small className="cb-faint mt-1 max-w-[90px] truncate text-[11px]">
              {activeSlice?.label ?? "—"}
            </small>
          </div>
        </div>
      </div>
    </>
  );
}
