"use client";
import { useId } from "react";
import { cn } from "@/lib/utils";
import { toDollars } from "@/lib/pos/totals";
import { money } from "../format";

/** Cents as "A$12.50" (a minus sign for money going out). */
export const cash = (cents: number) => `${cents < 0 ? "−" : ""}${money(Math.abs(toDollars(cents)), true)}`;

export const METHOD_LABEL: Record<string, string> = { cash: "Cash", external_card: "Card", reader_card: "Card" };

/** "Visa 4242" for a card paid on a reader. */
export const cardName = (c: { brand: string; last4: string }) => {
  const brand = ({ visa: "Visa", mastercard: "Mastercard", amex: "Amex", eftpos_au: "eftpos", jcb: "JCB", unionpay: "UnionPay" } as Record<string, string>)[c.brand] ?? "Card";
  return c.last4 ? `${brand} ending ${c.last4}` : brand;
};

export function Field({
  label,
  hint,
  error,
  className,
  ...rest
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string; error?: string | null }) {
  const id = useId();
  const note = error || hint;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-[13px] font-semibold text-wha-ink-2">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={!!error}
        aria-describedby={note ? `${id}-note` : undefined}
        className="h-11 w-full rounded-xl border-[1.5px] border-wha-line bg-white px-3 text-[15px] text-wha-navy outline-none placeholder:text-wha-muted focus:border-wha-blue aria-[invalid=true]:border-[#B42318]"
        {...rest}
      />
      {note ? (
        <span id={`${id}-note`} className={cn("text-xs", error ? "text-[#B42318]" : "text-wha-muted")}>
          {note}
        </span>
      ) : null}
    </div>
  );
}

/** A money input: digits with an optional decimal part. */
export const MoneyField = (props: React.ComponentProps<typeof Field>) => <Field inputMode="decimal" autoComplete="off" placeholder="0.00" {...props} />;

export function Check({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className="flex items-center gap-2.5 text-sm font-medium text-wha-navy">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="h-[18px] w-[18px] accent-wha-navy" />
      {label}
    </label>
  );
}

export function Row({ k, v, strong }: { k: React.ReactNode; v: React.ReactNode; strong?: boolean }) {
  return (
    <div className={cn("flex items-baseline justify-between gap-4 text-sm", strong ? "font-display text-lg font-bold text-wha-navy" : "text-wha-ink-2")}>
      <span className="min-w-0 break-words">{k}</span>
      <span className="shrink-0 tabular-nums">{v}</span>
    </div>
  );
}

/** How many are on hand, for tiles and tables. */
export function stockNote(p: { stock: number | null; low_stock_at: number | null }): { text: string; tone: "grey" | "amber" | "red" } | null {
  if (p.stock == null) return null;
  if (p.stock <= 0) return { text: p.stock < 0 ? `Out of stock (${p.stock})` : "Out of stock", tone: "red" };
  return { text: `${p.stock} in stock`, tone: p.low_stock_at != null && p.stock <= p.low_stock_at ? "amber" : "grey" };
}

/** "12" as 12; null when it isn't a whole number. */
export const parseCount = (text: string) => (/^\d{1,6}$/.test(text.trim()) ? Number(text) : null);
