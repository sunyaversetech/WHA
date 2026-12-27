"use client";

// Small building blocks for the 2026 super-admin console: page header, cards,
// filter tabs, status pills, buttons and table pieces. Styling follows the
// admin console design (white cards on the pale page, navy ink, pill buttons).

import React from "react";
import Link from "next/link";
import { Loader2, Search } from "lucide-react";
import { cn } from "@/lib/utils";

export const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wha-blue";

export function PageHeader({
  title,
  sub,
  actions,
}: {
  title: string;
  sub?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end gap-4">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h1 className="m-0 font-display text-[26px] font-bold leading-tight text-wha-navy">{title}</h1>
        {sub ? <p className="m-0 text-sm text-wha-muted">{sub}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function Panel({
  title,
  aside,
  children,
  className,
  bodyClassName,
  label,
}: {
  title?: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  label?: string;
}) {
  return (
    <section
      aria-label={label ?? title}
      className={cn("flex flex-col rounded-2xl border border-[#E8EDF5] bg-white", className)}>
      {title ? (
        <div className="flex items-baseline gap-3 px-5 pt-5">
          <h2 className="m-0 flex-1 font-display text-lg font-bold text-wha-navy">{title}</h2>
          {aside ? <span className="text-[13px] text-wha-muted">{aside}</span> : null}
        </div>
      ) : null}
      <div className={cn(title ? "p-5 pt-3" : "", bodyClassName)}>{children}</div>
    </section>
  );
}

export function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="m-0 font-label text-xs font-semibold uppercase tracking-[1.2px] text-wha-muted">
      {children}
    </h3>
  );
}

export type Tone = "green" | "amber" | "blue" | "grey" | "navy";

const TONES: Record<Tone, string> = {
  green: "bg-[#E7F6EE] text-[#1C7A45]",
  amber: "bg-[#FFF4E0] text-[#8A5200]",
  blue: "bg-wha-ice-2 text-wha-blue-dark",
  grey: "bg-[#F1F4F9] text-wha-muted",
  navy: "bg-[#F1F4F9] text-wha-navy",
};

export function Pill({ tone = "grey", children }: { tone?: Tone; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex h-[22px] items-center whitespace-nowrap rounded-full px-2.5 text-xs font-semibold",
        TONES[tone],
      )}>
      {children}
    </span>
  );
}

export type TabDef<K extends string> = { key: K; label: string; count?: number };

export function FilterTabs<K extends string>({
  tabs,
  value,
  onChange,
  label = "Filter",
}: {
  tabs: TabDef<K>[];
  value: K;
  onChange: (k: K) => void;
  label?: string;
}) {
  return (
    <div role="tablist" aria-label={label} className="flex flex-wrap gap-1.5">
      {tabs.map((t) => {
        const on = t.key === value;
        return (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(t.key)}
            className={cn(
              "flex h-9 items-center gap-2 rounded-full border-[1.5px] pl-3.5 text-sm font-semibold transition-colors",
              t.count === undefined ? "pr-3.5" : "pr-2",
              on
                ? "border-wha-navy bg-wha-navy text-white"
                : "border-wha-line bg-white text-wha-navy hover:border-wha-line-2",
              focusRing,
            )}>
            {t.label}
            {t.count !== undefined ? (
              <span
                className={cn(
                  "flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-xs",
                  on ? "bg-white/20 text-white" : "bg-[#F1F4F9] text-wha-ink-2",
                )}>
                {t.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

export function SearchField({
  value,
  onChange,
  label,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  className?: string;
}) {
  return (
    <label className={cn("relative block w-full sm:w-[300px]", className)}>
      <span className="sr-only">{label}</span>
      <Search
        aria-hidden="true"
        size={16}
        strokeWidth={2.2}
        className="pointer-events-none absolute left-[13px] top-1/2 -translate-y-1/2 text-wha-muted"
      />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={label}
        className={cn(
          "h-10 w-full rounded-full border-[1.5px] border-wha-line bg-white pl-9 pr-4 text-sm text-wha-navy placeholder:text-wha-muted",
          "focus-visible:border-wha-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue/30",
        )}
      />
    </label>
  );
}

type BtnVariant = "primary" | "outline" | "ghost" | "danger";

const BTN: Record<BtnVariant, string> = {
  primary: "border-0 bg-wha-navy text-white hover:bg-wha-navy-2",
  outline: "border-[1.5px] border-wha-navy bg-white text-wha-navy hover:bg-wha-ice-2",
  ghost: "border-0 bg-[#F2F5FA] text-wha-navy hover:bg-wha-ice",
  danger: "border-0 bg-[#B42318] text-white hover:bg-[#912018]",
};

type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: BtnVariant;
  size?: "md" | "sm";
  loading?: boolean;
};

export const Btn = React.forwardRef<HTMLButtonElement, BtnProps>(function Btn(
  { variant = "outline", size = "md", loading, className, children, disabled, type = "button", ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        size === "md" ? "h-10 px-[18px] text-sm" : "h-[34px] px-3.5 text-[13px]",
        BTN[variant],
        focusRing,
        className,
      )}
      {...rest}>
      {loading ? <Loader2 aria-hidden="true" size={15} className="animate-spin" /> : null}
      {children}
    </button>
  );
});

export function BtnLink({
  href,
  variant = "outline",
  size = "md",
  className,
  children,
}: {
  href: string;
  variant?: BtnVariant;
  size?: "md" | "sm";
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-semibold transition-colors",
        size === "md" ? "h-10 px-[18px] text-sm" : "h-[34px] px-3.5 text-[13px]",
        BTN[variant],
        focusRing,
        className,
      )}>
      {children}
    </Link>
  );
}

export function KpiTile({
  label,
  value,
  sub,
  subTone = "muted",
  href,
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  subTone?: "muted" | "green" | "amber";
  href?: string;
}) {
  const inner = (
    <>
      <span className="text-[13px] text-wha-muted">{label}</span>
      <span className="font-display text-2xl font-bold text-wha-navy">{value}</span>
      {sub ? (
        <span
          className={cn(
            "text-xs font-semibold",
            subTone === "green" ? "text-[#1C7A45]" : subTone === "amber" ? "text-[#8A5200]" : "text-wha-muted",
          )}>
          {sub}
        </span>
      ) : null}
    </>
  );
  const cls = "flex flex-col gap-1.5 rounded-2xl border border-[#E8EDF5] bg-white p-4 text-left";
  return href ? (
    <Link href={href} className={cn(cls, "transition-shadow hover:shadow-[0_18px_44px_rgba(5,30,58,0.08)]", focusRing)}>
      {inner}
    </Link>
  ) : (
    <div className={cls}>{inner}</div>
  );
}

export function Avatar({
  name,
  src,
  square,
  dark,
  size = 36,
}: {
  name?: string | null;
  src?: string | null;
  square?: boolean;
  dark?: boolean;
  size?: number;
}) {
  const ini = (name ?? "?")
    .replace(/[^A-Za-z0-9 ]/g, " ")
    .split(" ")
    .filter(Boolean)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size }}
      className={cn(
        "flex shrink-0 items-center justify-center overflow-hidden text-xs font-bold",
        square ? "rounded-[10px]" : "rounded-full",
        dark ? "bg-wha-navy text-white" : "bg-wha-ice text-wha-navy",
      )}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="h-full w-full object-cover" />
      ) : (
        ini || "?"
      )}
    </span>
  );
}

// ---- Tables ----

export function TableCard({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section aria-label={label} className="overflow-hidden rounded-2xl border border-[#E8EDF5] bg-white">
      <div className="overflow-x-auto">{children}</div>
    </section>
  );
}

export function Table({ children }: { children: React.ReactNode }) {
  return <table className="w-full border-collapse whitespace-nowrap text-sm text-[#253247]">{children}</table>;
}

export function THead({ children }: { children: React.ReactNode }) {
  return (
    <thead>
      <tr className="bg-[#F7F9FE] text-left text-xs text-wha-muted">{children}</tr>
    </thead>
  );
}

export function Th({ children, right, first }: { children?: React.ReactNode; right?: boolean; first?: boolean }) {
  return (
    <th
      scope="col"
      className={cn("py-3 pr-2 font-semibold", first ? "pl-5" : "pl-2", right && "text-right")}>
      {children}
    </th>
  );
}

export function Tr({
  children,
  className,
  id,
}: {
  children: React.ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <tr id={id} className={cn("border-t border-[#EDF0F6] transition-colors hover:bg-[#F7F9FE]", className)}>
      {children}
    </tr>
  );
}

export function Td({
  children,
  right,
  first,
  last,
  className,
}: {
  children?: React.ReactNode;
  right?: boolean;
  first?: boolean;
  last?: boolean;
  className?: string;
}) {
  return (
    <td
      className={cn(
        "py-3",
        first ? "pl-5 pr-2" : last ? "pl-2 pr-5" : "px-2",
        right && "text-right",
        className,
      )}>
      {children}
    </td>
  );
}

export function WhoCell({
  name,
  sub,
  src,
  square,
}: {
  name: string;
  sub?: React.ReactNode;
  src?: string | null;
  square?: boolean;
}) {
  return (
    <span className="flex items-center gap-2.5">
      <Avatar name={name} src={src} square={square} dark={square && !src} />
      <span className="flex min-w-0 flex-col">
        <span className="max-w-[260px] truncate font-semibold text-wha-navy">{name}</span>
        {sub ? <span className="max-w-[260px] truncate text-xs text-wha-muted">{sub}</span> : null}
      </span>
    </span>
  );
}

export function EmptyState({ children }: { children: React.ReactNode }) {
  return <p className="m-0 p-10 text-center text-sm text-wha-muted">{children}</p>;
}

export function LoadingState({ label = "Loading" }: { label?: string }) {
  return (
    <div role="status" aria-label={label} className="flex flex-col gap-3 p-5">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="h-11 animate-pulse rounded-xl bg-[#EDF2FA]" />
      ))}
      <span className="sr-only">{label}…</span>
    </div>
  );
}

export function ErrorState({ onRetry, what = "this list" }: { onRetry?: () => void; what?: string }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 p-10 text-center text-sm text-wha-ink-2">
      <span>We couldn’t load {what}.</span>
      {onRetry ? (
        <Btn size="sm" onClick={onRetry}>
          Try again
        </Btn>
      ) : null}
    </div>
  );
}

/** Marks a feature that has no backend yet. */
export function SoonTag({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-[18px] items-center rounded-full bg-white/10 px-1.5 font-label text-[10px] font-semibold uppercase tracking-wider",
        className,
      )}>
      Soon
    </span>
  );
}

export function NeedsBackend({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2.5 rounded-xl border border-dashed border-wha-line-2 bg-wha-ice-2/60 px-3.5 py-3 text-[13px] leading-5 text-wha-ink-2">
      <span className="mt-[1px] inline-flex h-[18px] shrink-0 items-center rounded-full bg-wha-navy px-2 font-label text-[10px] font-semibold uppercase tracking-wider text-white">
        Needs backend
      </span>
      <span>{children}</span>
    </div>
  );
}

export function Notice({ tone = "blue", children }: { tone?: "blue" | "green" | "amber"; children: React.ReactNode }) {
  return (
    <div
      role="status"
      className={cn(
        "rounded-xl px-3.5 py-3 text-sm font-semibold leading-5",
        tone === "green" ? "bg-[#E7F6EE] text-[#14532D]" : tone === "amber" ? "bg-[#FFF4E0] text-[#6B3F00]" : "bg-wha-ice-2 text-wha-navy",
      )}>
      {children}
    </div>
  );
}

/** Two-column key/value row used in drawers. */
export function KV({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-4 border-b border-[#F0F3F8] py-1.5 text-sm">
      <span className="w-[150px] shrink-0 text-wha-muted">{k}</span>
      <span className="min-w-0 flex-1 break-words font-medium text-wha-navy">{children}</span>
    </div>
  );
}

export function StatBox({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 rounded-xl bg-[#F7F9FE] p-3">
      <span className="text-xs text-wha-muted">{k}</span>
      <span className="font-display text-lg font-bold text-wha-navy">{v}</span>
    </div>
  );
}

/** Single-choice chips (role="radiogroup"), as in the design's drawer forms. */
export function ChoiceChips<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T | null;
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-[13px] font-semibold text-wha-ink-2">{label}</span>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
        {options.map((o) => {
          const on = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(o.value)}
              className={cn(
                "h-[34px] rounded-full border-[1.5px] px-3 text-[13px] font-semibold transition-colors",
                on ? "border-wha-navy bg-wha-navy text-white" : "border-wha-line bg-white text-wha-navy hover:border-wha-line-2",
                focusRing,
              )}>
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export const inputCls =
  "w-full rounded-xl border-[1.5px] border-wha-line bg-white px-3 py-2.5 text-sm text-wha-navy placeholder:text-wha-muted focus-visible:border-wha-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue/30";

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-semibold text-wha-navy">{label}</span>
      {children}
      {hint ? <span className="text-xs text-wha-muted">{hint}</span> : null}
    </label>
  );
}
