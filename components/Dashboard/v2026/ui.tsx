"use client";
// Building blocks for the 2026 business dashboard, styled after the
// "WHA for Business — dashboard 2026" design.
import React, { useEffect, useId, useRef } from "react";
import Link from "next/link";
import { Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { TONE_CLASS, type Tone } from "./format";

export function PageHeader({
  title,
  sub,
  actions,
}: {
  title: React.ReactNode;
  sub?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h1 className="m-0 font-display text-[26px] font-bold leading-tight text-wha-navy">{title}</h1>
        {sub ? <p className="m-0 text-sm text-wha-muted">{sub}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function Section({
  title,
  label,
  className,
  children,
  action,
}: {
  title?: React.ReactNode;
  label?: string;
  className?: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <section
      aria-label={label ?? (typeof title === "string" ? title : undefined)}
      className={cn("rounded-2xl border border-[#E8EDF5] bg-white p-5", className)}>
      {title ? (
        <div className="mb-3 flex items-center gap-3">
          <h2 className="m-0 flex-1 font-display text-lg font-bold text-wha-navy">{title}</h2>
          {action}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function StatTile({
  k,
  v,
  sub,
  href,
  loading,
}: {
  k: string;
  v: React.ReactNode;
  sub?: React.ReactNode;
  href?: string;
  loading?: boolean;
}) {
  const inner = (
    <>
      <span className="text-[13px] text-wha-muted">{k}</span>
      {loading ? (
        <span className="my-1 block h-7 w-24 animate-pulse rounded-lg bg-[#E2E9F5]" />
      ) : (
        <span className="font-display text-2xl font-bold text-wha-navy">{v}</span>
      )}
      {sub ? <span className="text-xs text-wha-muted">{sub}</span> : null}
    </>
  );
  const cls =
    "flex flex-col gap-1.5 rounded-2xl border border-[#E8EDF5] bg-white p-4 text-left text-wha-navy";
  return href ? (
    <Link href={href} className={cn(cls, "transition-shadow hover:shadow-[0_18px_44px_rgba(5,30,58,0.08)] focus-visible:outline-2 focus-visible:outline-wha-blue")}>
      {inner}
    </Link>
  ) : (
    <div className={cls}>{inner}</div>
  );
}

export function StatGrid({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">{children}</div>;
}

export function Pill({ tone = "neutral", children }: { tone?: Tone; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex h-[22px] items-center whitespace-nowrap rounded-full px-2.5 text-xs font-semibold", TONE_CLASS[tone])}>
      {children}
    </span>
  );
}

export function Avatar({ name, image, square, size = 36 }: { name?: string | null; image?: string | null; square?: boolean; size?: number }) {
  const ini = (name ?? "")
    .replace(/[^A-Za-z ]/g, "")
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
        "flex shrink-0 items-center justify-center overflow-hidden bg-cover bg-center text-xs font-bold",
        square ? "rounded-[10px] bg-wha-navy text-white" : "rounded-full bg-wha-ice text-wha-navy",
      )}>
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={image} alt="" className="h-full w-full object-cover" />
      ) : (
        ini || "?"
      )}
    </span>
  );
}

type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "outline" | "ghost" | "danger";
  size?: "md" | "sm";
  ref?: React.Ref<HTMLButtonElement>;
};

export const btnClass = (variant: BtnProps["variant"] = "outline", size: BtnProps["size"] = "md") =>
  cn(
    "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-semibold transition-[transform,background-color,color,box-shadow] duration-300 hover:-translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wha-blue disabled:cursor-not-allowed disabled:translate-y-0 disabled:border-0 disabled:bg-wha-line disabled:text-[#8492A6]",
    size === "md" ? "h-10 px-[18px] text-sm" : "h-[34px] px-3.5 text-[13px]",
    variant === "primary" && "border-0 bg-wha-navy text-white hover:bg-wha-navy-2",
    variant === "outline" && "border-[1.5px] border-wha-navy bg-white text-wha-navy",
    variant === "ghost" && "border-[1.5px] border-wha-line bg-white text-wha-navy",
    variant === "danger" && "border-[1.5px] border-[#B42318] bg-white text-[#B42318]",
  );

export function Btn({ variant = "outline", size = "md", className, type = "button", ...rest }: BtnProps) {
  return <button type={type} className={cn(btnClass(variant, size), className)} {...rest} />;
}

export function BtnLink({
  href,
  variant = "outline",
  size = "md",
  className,
  children,
}: {
  href: string;
  variant?: BtnProps["variant"];
  size?: BtnProps["size"];
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Link href={href} className={cn(btnClass(variant, size), className)}>
      {children}
    </Link>
  );
}

/** Pill tabs. Pass `href` for links between pages, or `onSelect` for in-page tabs. */
export function Tabs<T extends string>({
  label,
  items,
  value,
  onSelect,
}: {
  label: string;
  items: { value: T; label: string; count?: number | null; href?: string }[];
  value: T;
  onSelect?: (v: T) => void;
}) {
  const cls = (on: boolean) =>
    cn(
      "flex h-9 shrink-0 items-center gap-2 rounded-full border-[1.5px] pl-3.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wha-blue",
      on ? "border-wha-navy bg-wha-navy text-white" : "border-wha-line bg-white text-wha-navy hover:border-wha-line-2",
    );
  const count = (on: boolean, n?: number | null) =>
    n == null ? (
      <span className="pr-1.5" />
    ) : (
      <span
        className={cn(
          "mr-1.5 inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-full px-1.5 text-xs",
          on ? "bg-white/20" : "bg-wha-ice-2",
        )}>
        {n}
      </span>
    );
  if (items.some((i) => i.href)) {
    return (
      <nav aria-label={label} className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
        {items.map((i) => {
          const on = i.value === value;
          return (
            <Link key={i.value} href={i.href ?? "#"} aria-current={on ? "page" : undefined} className={cls(on)}>
              {i.label}
              {count(on, i.count)}
            </Link>
          );
        })}
      </nav>
    );
  }
  return (
    <div role="tablist" aria-label={label} className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
      {items.map((i) => {
        const on = i.value === value;
        return (
          <button key={i.value} type="button" role="tab" aria-selected={on} onClick={() => onSelect?.(i.value)} className={cls(on)}>
            {i.label}
            {count(on, i.count)}
          </button>
        );
      })}
    </div>
  );
}

export function SearchBox({
  label,
  value,
  onChange,
  className,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  className?: string;
}) {
  return (
    <label className={cn("relative block w-full sm:w-[300px]", className)}>
      <span className="sr-only">{label}</span>
      <Search aria-hidden="true" size={16} className="pointer-events-none absolute left-3.5 top-3 text-wha-muted" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={label}
        className="h-10 w-full rounded-full border-[1.5px] border-wha-line bg-white pl-9 pr-3.5 text-sm text-wha-navy outline-none placeholder:text-wha-muted focus:border-wha-blue"
      />
    </label>
  );
}

/** A table card. Children are <thead>/<tbody>. Scrolls sideways on small screens. */
export function TableCard({ label, children, empty }: { label: string; children: React.ReactNode; empty?: React.ReactNode }) {
  return (
    <section aria-label={label} className="overflow-hidden rounded-2xl border border-[#E8EDF5] bg-white">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse whitespace-nowrap text-sm">{children}</table>
      </div>
      {empty ? <p className="m-0 p-10 text-center text-wha-muted">{empty}</p> : null}
    </section>
  );
}

export const th = "px-2 py-3 text-left text-xs font-semibold text-wha-muted first:pl-5 last:pr-5";
export const td = "px-2 py-3 text-wha-ink-2 first:pl-5 last:pr-5";
export const tr = "border-t border-[#EDF0F6] transition-colors hover:bg-[#F7F9FE]";
export const theadRow = "bg-[#F7F9FE]";

export function RowSkeleton({ cols, rows = 5 }: { cols: number; rows?: number }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, i) => (
        <tr key={i} className={tr}>
          {Array.from({ length: cols }).map((__, j) => (
            <td key={j} className={td}>
              <span className="block h-4 w-full max-w-[140px] animate-pulse rounded bg-[#E2E9F5]" />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

export function Notice({ tone = "blue", children, action }: { tone?: "blue" | "amber" | "green" | "red"; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div
      role="status"
      className={cn(
        "flex flex-wrap items-center gap-3 rounded-[14px] px-4 py-3 text-sm font-semibold leading-5",
        tone === "blue" && "bg-wha-ice-2 text-wha-navy",
        tone === "amber" && "bg-[#FFF4E0] text-[#7A4A00]",
        tone === "green" && "bg-[#E7F6EE] text-[#145C34]",
        tone === "red" && "bg-[#FDECEC] text-[#8A1C1C]",
      )}>
      <span className="min-w-0 flex-1">{children}</span>
      {action}
    </div>
  );
}

export function ComingSoon({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-wha-line-2 bg-white px-6 py-10 text-center">
      <span className="font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-wha-blue-dark">Coming soon</span>
      <span className="font-display text-lg font-bold text-wha-navy">{title}</span>
      {children ? <span className="max-w-md text-sm leading-relaxed text-wha-muted">{children}</span> : null}
    </div>
  );
}

export function SubHeading({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="m-0 font-label text-xs font-semibold uppercase tracking-[1.2px] text-wha-muted">{children}</h3>
  );
}

export function KV({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex gap-4 border-b border-[#F0F3F8] py-1.5 text-sm">
      <span className="w-[150px] shrink-0 text-wha-muted">{k}</span>
      <span className="min-w-0 flex-1 font-medium text-wha-navy">{v}</span>
    </div>
  );
}

/**
 * The design's right-hand drawer. A modal dialog: Escape and the backdrop
 * close it, focus moves in on open and back to the opener on close.
 */
export function Drawer({
  open,
  onClose,
  title,
  avatar,
  pill,
  subs,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  avatar?: React.ReactNode;
  pill?: React.ReactNode;
  subs?: React.ReactNode[];
  children?: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const opener = useRef<Element | null>(null);

  useEffect(() => {
    if (!open) return;
    opener.current = document.activeElement;
    const t = setTimeout(() => closeRef.current?.focus(), 20);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab" && panelRef.current) {
        const f = panelRef.current.querySelectorAll<HTMLElement>(
          'a[href],button:not([disabled]),textarea,input,select,[tabindex]:not([tabindex="-1"])',
        );
        if (!f.length) return;
        const first = f[0];
        const last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(t);
      document.removeEventListener("keydown", onKey);
      if (opener.current instanceof HTMLElement) opener.current.focus();
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <>
      <div className="fixed inset-0 z-[60] bg-wha-navy/35 motion-safe:animate-in motion-safe:fade-in" onClick={onClose} />
      <aside
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="fixed inset-y-0 right-0 z-[61] flex w-full flex-col bg-white shadow-[-12px_0_40px_rgba(5,30,58,0.15)] sm:w-[580px] motion-safe:animate-in motion-safe:slide-in-from-right-10">
        <div className="flex shrink-0 items-start gap-3.5 border-b border-[#EDF0F6] px-6 pb-4 pt-5">
          {avatar}
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 id={titleId} className="m-0 font-display text-xl font-bold text-wha-navy">
                {title}
              </h2>
              {pill}
            </div>
            {subs?.filter(Boolean).map((s, i) => (
              <span key={i} className="text-[13px] text-wha-muted">
                {s}
              </span>
            ))}
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F2F5FA] text-wha-navy focus-visible:outline-2 focus-visible:outline-wha-blue">
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 py-[18px]">{children}</div>
        {footer ? (
          <div className="flex shrink-0 flex-wrap justify-end gap-2.5 border-t border-[#EDF0F6] px-6 pb-5 pt-3.5">{footer}</div>
        ) : null}
      </aside>
    </>
  );
}

export function DrawerStats({ items }: { items: { k: string; v: React.ReactNode }[] }) {
  if (!items.length) return null;
  return (
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
      {items.map((s) => (
        <div key={s.k} className="flex flex-col gap-1 rounded-xl bg-[#F7F9FE] p-3">
          <span className="text-xs text-wha-muted">{s.k}</span>
          <span className="font-display text-lg font-bold text-wha-navy">{s.v}</span>
        </div>
      ))}
    </div>
  );
}

/** A choice made by tapping one chip, as the design's drawers do. */
export function ChipChoice<T extends string>({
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
          const on = value === o.value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(o.value)}
              className={cn(
                "h-[34px] rounded-full border-[1.5px] px-3 text-[13px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wha-blue",
                on ? "border-wha-navy bg-wha-navy text-white" : "border-wha-line bg-white text-wha-navy",
              )}>
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function ModeBox({ title, children, hint }: { title: string; children: React.ReactNode; hint?: string }) {
  return (
    <div className="flex flex-col gap-3 rounded-[14px] border border-wha-line bg-[#F7F9FE] p-4">
      <span className="text-[15px] font-bold text-wha-navy">{title}</span>
      {children}
      {hint ? <span className="text-xs leading-[18px] text-wha-muted">{hint}</span> : null}
    </div>
  );
}

export function TextArea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string }) {
  const { label, className, ...rest } = props;
  return (
    <label className="flex flex-col gap-1.5">
      <span className="sr-only">{label}</span>
      <textarea
        rows={3}
        placeholder={label}
        className={cn(
          "resize-none rounded-xl border-[1.5px] border-wha-line bg-white px-3 py-2.5 text-sm text-wha-navy outline-none focus:border-wha-blue",
          className,
        )}
        {...rest}
      />
    </label>
  );
}
