"use client";
// The booking flow inside the website widget: service → time → details →
// pay or confirm → done. It uses the routes the app books with (hold a time,
// price it, book), signed with the widget's guest token and never a cookie,
// because a browser won't send WHA's cookies to a frame on another website.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Check, ChevronLeft, ChevronRight, Clock } from "lucide-react";
import { useEmbed } from "./EmbedShell";

const EmbedPayment = dynamic(() => import("./EmbedPayment"), { ssr: false });

export type EmbedService = {
  id: string;
  name: string;
  description: string | null;
  category: string | null;
  price: number;
  price_type: string;
  duration: number;
  /** No set length: the time is held for the rest of the day. */
  open_ended: boolean;
  pay_methods: ("card" | "venue")[];
  deposit_percent: number | null;
  /** More than 1 when several can be booked at once (courts, tables). */
  max_quantity: number;
  /** Whether the length can be 1 to 4 blocks of `duration`. */
  duration_blocks: boolean;
  /** Team members the customer may choose between; empty when they don't choose. */
  members: { id: string; name: string; title: string | null }[];
};

export type EmbedData = {
  slug: string;
  name: string;
  image: string | null;
  city: string | null;
  services: EmbedService[];
  book_ahead_days: number | null;
  allowed_domains: string[];
  site_url: string;
};

type Amounts = {
  total: number;
  promo_discount: number;
  deposit: boolean;
  pay_now: number;
  amount_due: number;
  due_at_venue?: number;
};
type Quote = {
  method: "card" | "venue" | "free";
  request: boolean;
  amounts: Amounts;
  checkout: { id: string; expires_at: string } | null;
  payment: { client_secret: string } | null;
};
type Hold = { lock_id: string; employee_id: string | null; start_time: string; items: { service_id: string; quantity: number; multiplier: number }[]; until: number };
type Step = "service" | "time" | "details" | "pay" | "done";

class ApiError extends Error {
  code: string | null;
  field: string | null;
  constructor(message: string, code: string | null, field: string | null) {
    super(message);
    this.code = code;
    this.field = field;
  }
}

async function api<T>(url: string, init: { method?: string; body?: unknown; token?: string | null } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: init.method ?? "GET",
      credentials: "omit",
      headers: {
        Accept: "application/json",
        ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(init.token ? { "X-WHA-Embed": init.token } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiError("Couldn't reach the booking service. Check your connection and try again.", "NETWORK", null);
  }
  const json: any = await res.json().catch(() => null);
  if (!res.ok || json?.success === false) {
    const raw = json?.message ?? (typeof json?.error === "string" ? json.error : json?.error?.message);
    const message = res.status === 429 ? "Too many attempts. Wait a moment and try again." : typeof raw === "string" ? raw.replace(/^[A-Z_]+:\s*/, "") : "Something went wrong. Please try again.";
    throw new ApiError(message, json?.code ?? null, json?.field ?? null);
  }
  return json as T;
}

const money = (n: number) => `A$${(Math.round(n * 100) / 100).toFixed(2).replace(/\.00$/, "")}`;
const lengthText = (mins: number) => {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h === 0 ? `${m} min` : m === 0 ? `${h} hr` : `${h} hr ${m} min`;
};
const pad = (n: number) => String(n).padStart(2, "0");
const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const timeText = (iso: string) => new Intl.DateTimeFormat("en-AU", { hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso));
const dateText = (iso: string) => new Intl.DateTimeFormat("en-AU", { weekday: "long", day: "numeric", month: "long" }).format(new Date(iso));

function priceText(s: EmbedService): string {
  if (s.price_type === "Free" || s.price <= 0) return "Free";
  if (s.price_type === "Custom") return "Price on request";
  return `${s.price_type === "From" ? "From " : ""}${money(s.price)}`;
}

const btn =
  "inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-[color-mix(in_srgb,var(--e-text)_22%,transparent)] bg-[var(--e-primary)] px-5 text-sm font-bold text-[var(--e-on-primary)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50";
const chip = (on: boolean) =>
  `min-h-10 rounded-full border px-4 text-sm font-semibold transition-colors ${
    on
      ? "border-[var(--e-primary)] bg-[var(--e-primary)] text-[var(--e-on-primary)]"
      : "border-[var(--e-line)] bg-[var(--e-bg)] text-[var(--e-text)] hover:bg-[var(--e-surface)]"
  }`;
const input =
  "min-h-11 w-full rounded-xl border border-[var(--e-line)] bg-[var(--e-bg)] px-3.5 text-[15px] text-[var(--e-text)] outline-none placeholder:text-[var(--e-muted)] focus:border-[var(--e-text)]";
const label = "mb-1.5 block text-xs font-bold text-[var(--e-muted)]";

function Countdown({ until, onEnd }: { until: number; onEnd: () => void }) {
  const [left, setLeft] = useState(() => Math.max(0, Math.round((until - Date.now()) / 1000)));
  const end = useRef(onEnd);
  useEffect(() => {
    end.current = onEnd;
  }, [onEnd]);
  useEffect(() => {
    const t = window.setInterval(() => {
      const s = Math.max(0, Math.round((until - Date.now()) / 1000));
      setLeft(s);
      if (s <= 0) {
        window.clearInterval(t);
        end.current();
      }
    }, 1000);
    return () => window.clearInterval(t);
  }, [until]);
  return (
    <p className="m-0 flex items-center gap-2 rounded-xl bg-[var(--e-surface)] px-3.5 py-2.5 text-[13px] font-semibold" role="timer">
      <Clock size={15} aria-hidden="true" />
      <span className="flex-1">We&apos;re holding this time for you</span>
      <span className="tabular-nums">
        {Math.floor(left / 60)}:{pad(left % 60)}
      </span>
    </p>
  );
}

export default function EmbedBooking({ data, serviceId }: { data: EmbedData; serviceId: string | null }) {
  const { parent, post } = useEmbed();
  const today = useMemo(() => new Date(), []);
  const lastDay = useMemo(() => addDays(today, data.book_ahead_days ?? 90), [today, data.book_ahead_days]);
  const preselected = useMemo(() => data.services.find((s) => s.id === serviceId) ?? null, [data.services, serviceId]);

  const [step, setStep] = useState<Step>(preselected ? "time" : "service");
  const [service, setService] = useState<EmbedService | null>(preselected);
  const [member, setMember] = useState<string>("any");
  const [quantity, setQuantity] = useState(1);
  const [blocks, setBlocks] = useState(1);
  const [weekStart, setWeekStart] = useState(() => dayKey(today));
  const [date, setDate] = useState(() => dayKey(today));
  const [slot, setSlot] = useState<string | null>(null);
  const [details, setDetails] = useState({ name: "", email: "", phone: "" });
  const [hold, setHold] = useState<Hold | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; field: string | null } | null>(null);
  const [done, setDone] = useState<{ id: string; request: boolean } | null>(null);
  const token = useRef<{ value: string; until: number; email: string } | null>(null);
  const idempotency = useRef<string>("");
  const heading = useRef<HTMLHeadingElement>(null);

  const timezone = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone || "Australia/Sydney", []);
  const minutes = service ? service.duration * blocks : 0;

  const go = useCallback((next: Step) => {
    setError(null);
    setStep(next);
    // Screen readers and keyboards land on the new step's title.
    window.setTimeout(() => heading.current?.focus(), 0);
  }, []);

  const slots = useQuery({
    queryKey: ["embed-slots", service?.id, date, member, minutes, timezone],
    enabled: !!service && step === "time",
    staleTime: 20_000,
    queryFn: () => {
      const q = new URLSearchParams({ service_id: service!.id, date, timezone, duration_minutes: String(minutes) });
      if (member !== "any") q.set("employee_id", member);
      return api<{ available_slots: string[]; slot_remaining?: Record<string, number> }>(`/api/bookings/available-slots?${q}`);
    },
  });
  const times = slots.data?.available_slots ?? [];
  const remaining = slot ? slots.data?.slot_remaining?.[slot] : undefined;

  const week = useMemo(() => {
    const [y, m, d] = weekStart.split("-").map(Number);
    const start = new Date(y, m - 1, d);
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }, [weekStart]);
  const canGoBack = weekStart > dayKey(today);
  const canGoOn = dayKey(addDays(week[6], 1)) <= dayKey(lastDay);
  const moveWeek = (dir: 1 | -1) => {
    const next = addDays(week[0], dir * 7);
    const key = dayKey(next) < dayKey(today) ? dayKey(today) : dayKey(next);
    setWeekStart(key);
    setDate(key);
    setSlot(null);
  };

  const pickService = (s: EmbedService) => {
    setService(s);
    setMember("any");
    setQuantity(1);
    setBlocks(1);
    setSlot(null);
    setHold(null);
    setQuote(null);
    go("time");
  };

  /** Price a held time for a way of paying. */
  const price = async (h: Hold, method: "card" | "venue", auth: string) =>
    api<Quote & { success: true }>("/api/embed/checkout", {
      method: "POST",
      token: auth,
      body: { lock_id: h.lock_id, service_id: service!.id, start_time: h.start_time, items: h.items, employee_id: h.employee_id, method },
    });

  const fail = (err: unknown) => {
    const e = err instanceof ApiError ? err : new ApiError("Something went wrong. Please try again.", null, null);
    if (e.code === "EMBED_SESSION_EXPIRED" || e.code === "ACCOUNT_NOT_FOUND") {
      token.current = null;
      setHold(null);
      setQuote(null);
      setStep("details");
    } else if (e.code === "SLOT_TAKEN" || e.code === "LOCK_EXPIRED" || e.code === "TOO_SOON" || e.code === "OUT_OF_STOCK" || /^(SLOT_TAKEN|LOCK_INVALID|OUT_OF_STOCK)/.test(e.code ?? "")) {
      setHold(null);
      setQuote(null);
      setSlot(null);
      setStep("time");
      void slots.refetch();
      setError({ message: e.code === "TOO_SOON" ? e.message : "That time has just been taken. Please pick another.", field: null });
      return;
    }
    setError({ message: e.message, field: e.field });
  };

  /** Details → a guest session, hold the time, price it. */
  const submitDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!service || !slot || busy) return;
    setBusy(true);
    setError(null);
    try {
      const email = details.email.trim().toLowerCase();
      if (!token.current || token.current.until < Date.now() + 60_000 || token.current.email !== email) {
        const s = await api<{ token: string; expires_in: number }>("/api/embed/session", {
          method: "POST",
          body: {
            slug: data.slug,
            name: details.name,
            email,
            phone: details.phone,
            ...(parent.state === "allowed" ? { domain: parent.domain } : {}),
          },
        });
        token.current = { value: s.token, until: Date.now() + s.expires_in * 1000, email };
      }
      const items = [{ service_id: service.id, quantity: Math.min(quantity, remaining ?? quantity), multiplier: blocks }];
      const lock = await api<{ lock_id: string; employee_id: string | null }>("/api/bookings/lock", {
        method: "POST",
        token: token.current.value,
        body: { service_id: service.id, employee_id: member === "any" ? null : member, start_time: slot, timezone, items },
      });
      const h: Hold = { lock_id: lock.lock_id, employee_id: lock.employee_id, start_time: slot, items, until: Date.now() + 5 * 60_000 };
      const q = await price(h, service.pay_methods[0], token.current.value);
      idempotency.current = `embed-${lock.lock_id}`;
      setHold(q.checkout ? { ...h, until: new Date(q.checkout.expires_at).getTime() } : h);
      setQuote(q);
      go("pay");
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  const changeMethod = async (method: "card" | "venue") => {
    if (!hold || !token.current || busy || (quote && (quote.method === method || (quote.method === "free" && method === "card")))) return;
    setBusy(true);
    setError(null);
    try {
      const q = await price(hold, method, token.current.value);
      if (q.checkout) setHold({ ...hold, until: new Date(q.checkout.expires_at).getTime() });
      setQuote(q);
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  /** Book the held time (after the card went through, when there is one). */
  const book = useCallback(async () => {
    if (!hold || !service || !token.current || !quote) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ data: { _id: string } }>("/api/bookings", {
        method: "POST",
        token: token.current.value,
        body: {
          lock_id: hold.lock_id,
          service_id: service.id,
          start_time: hold.start_time,
          items: hold.items,
          employee_id: hold.employee_id,
          idempotency_key: idempotency.current,
          ...(quote.checkout ? { checkout_id: quote.checkout.id } : {}),
        },
      });
      const id = String(res.data._id);
      setDone({ id, request: quote.request });
      setStep("done");
      // Only the website the business allowed hears about the booking.
      post({ type: "WHA_BOOKING_SUCCESS", bookingId: id });
      window.setTimeout(() => heading.current?.focus(), 0);
    } catch (err) {
      const e = err instanceof ApiError ? err : null;
      setError({
        message: quote.payment
          ? `${e?.message ?? "We couldn't finish the booking."} If your card was charged, it will be refunded. Please contact ${data.name} if you need help.`
          : (e?.message ?? "We couldn't finish the booking. Please try again."),
        field: null,
      });
    } finally {
      setBusy(false);
    }
  }, [hold, service, quote, post, data.name]);

  const holdEnded = useCallback(() => {
    setHold(null);
    setQuote(null);
    setSlot(null);
    setStep("time");
    setError({ message: "The time we were holding ran out. Please pick a time again.", field: null });
  }, []);

  const reset = () => {
    setService(preselected);
    setSlot(null);
    setHold(null);
    setQuote(null);
    setDone(null);
    go(preselected ? "time" : "service");
  };

  const back = step === "time" && !preselected ? "service" : step === "details" ? "time" : step === "pay" ? "details" : null;
  const grouped = useMemo(() => {
    const groups = new Map<string, EmbedService[]>();
    for (const s of data.services) {
      const k = s.category?.trim() || "";
      groups.set(k, [...(groups.get(k) ?? []), s]);
    }
    return [...groups.entries()];
  }, [data.services]);

  const title =
    step === "service" ? "Choose a service" : step === "time" ? "Choose a time" : step === "details" ? "Your details" : step === "pay" ? "Review and confirm" : done?.request ? "Request sent" : "You're booked";

  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-center gap-3">
        {back ? (
          <button
            type="button"
            onClick={() => {
              if (step === "pay") {
                setHold(null);
                setQuote(null);
              }
              go(back);
            }}
            aria-label="Back"
            className="grid size-10 shrink-0 place-items-center rounded-full border border-[var(--e-line)] bg-[var(--e-bg)] text-[var(--e-text)] hover:bg-[var(--e-surface)]">
            <ArrowLeft size={18} aria-hidden="true" />
          </button>
        ) : null}
        <div className="min-w-0 flex-1">
          <p className="m-0 truncate text-xs font-semibold text-[var(--e-muted)]">
            {data.name}
            {data.city ? ` · ${data.city}` : ""}
          </p>
          <h1 ref={heading} tabIndex={-1} className="m-0 text-xl font-extrabold leading-tight outline-none">
            {title}
          </h1>
        </div>
      </header>

      {error ? (
        <p role="alert" className="m-0 rounded-xl border border-[var(--e-danger)] px-3.5 py-2.5 text-[13px] font-semibold text-[var(--e-danger)]">
          {error.message}
        </p>
      ) : null}

      {step === "service" ? (
        data.services.length === 0 ? (
          <p className="m-0 py-8 text-center text-sm text-[var(--e-muted)]">There&apos;s nothing to book online yet.</p>
        ) : (
          <div className="flex flex-col gap-4">
            {grouped.map(([category, list]) => (
              <section key={category || "all"} aria-label={category || "Services"} className="flex flex-col gap-2">
                {category ? <h2 className="m-0 text-xs font-bold uppercase tracking-wide text-[var(--e-muted)]">{category}</h2> : null}
                {list.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => pickService(s)}
                    className="flex w-full items-center gap-3 rounded-xl border border-[var(--e-line)] bg-[var(--e-bg)] px-4 py-3 text-left text-[var(--e-text)] transition-colors hover:bg-[var(--e-surface)]">
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-bold">{s.name}</span>
                      <span className="block text-[13px] text-[var(--e-muted)]">
                        {s.open_ended ? "Length varies" : lengthText(s.duration)}
                        {s.description ? ` · ${s.description.length > 90 ? `${s.description.slice(0, 90)}…` : s.description}` : ""}
                      </span>
                    </span>
                    <span className="shrink-0 text-sm font-bold">{priceText(s)}</span>
                    <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-[var(--e-muted)]" />
                  </button>
                ))}
              </section>
            ))}
          </div>
        )
      ) : null}

      {step === "time" && service ? (
        <div className="flex flex-col gap-4">
          <p className="m-0 rounded-xl bg-[var(--e-surface)] px-3.5 py-2.5 text-[13px]">
            <strong>{service.name}</strong> · {service.open_ended ? "Length varies" : lengthText(minutes)} · {priceText(service)}
          </p>

          {service.members.length > 1 ? (
            <fieldset className="m-0 border-0 p-0">
              <legend className={label}>Who with</legend>
              <div className="flex flex-wrap gap-2">
                {[{ id: "any", name: "Anyone available" }, ...service.members].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={member === m.id}
                    onClick={() => {
                      setMember(m.id);
                      setSlot(null);
                    }}
                    className={chip(member === m.id)}>
                    {m.name}
                  </button>
                ))}
              </div>
            </fieldset>
          ) : null}

          {service.duration_blocks ? (
            <fieldset className="m-0 border-0 p-0">
              <legend className={label}>How long</legend>
              <div className="flex flex-wrap gap-2">
                {[1, 2, 3, 4].map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={blocks === n}
                    onClick={() => {
                      setBlocks(n);
                      setSlot(null);
                    }}
                    className={chip(blocks === n)}>
                    {lengthText(service.duration * n)}
                  </button>
                ))}
              </div>
            </fieldset>
          ) : null}

          {service.max_quantity > 1 ? (
            <div>
              <label htmlFor="e-qty" className={label}>
                How many
              </label>
              <select id="e-qty" value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} className={`${input} max-w-28`}>
                {Array.from({ length: Math.min(service.max_quantity, remaining ?? service.max_quantity, 20) }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          <div>
            <div className="mb-2 flex items-center gap-2">
              <span className="flex-1 text-sm font-bold">
                {new Intl.DateTimeFormat("en-AU", { month: "long", year: "numeric" }).format(week[0])}
              </span>
              <button
                type="button"
                onClick={() => moveWeek(-1)}
                disabled={!canGoBack}
                aria-label="Earlier dates"
                className="grid size-10 place-items-center rounded-full border border-[var(--e-line)] bg-[var(--e-bg)] text-[var(--e-text)] disabled:opacity-40">
                <ChevronLeft size={18} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => moveWeek(1)}
                disabled={!canGoOn}
                aria-label="Later dates"
                className="grid size-10 place-items-center rounded-full border border-[var(--e-line)] bg-[var(--e-bg)] text-[var(--e-text)] disabled:opacity-40">
                <ChevronRight size={18} aria-hidden="true" />
              </button>
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {week.map((d) => {
                const k = dayKey(d);
                const off = k > dayKey(lastDay);
                const on = k === date;
                return (
                  <button
                    key={k}
                    type="button"
                    disabled={off}
                    aria-pressed={on}
                    aria-label={new Intl.DateTimeFormat("en-AU", { weekday: "long", day: "numeric", month: "long" }).format(d)}
                    onClick={() => {
                      setDate(k);
                      setSlot(null);
                    }}
                    className={`flex min-h-14 flex-col items-center justify-center rounded-xl border text-[var(--e-text)] disabled:opacity-35 ${
                      on ? "border-[var(--e-primary)] bg-[var(--e-primary)] !text-[var(--e-on-primary)]" : "border-[var(--e-line)] bg-[var(--e-bg)] hover:bg-[var(--e-surface)]"
                    }`}>
                    <span className="text-[11px] font-semibold opacity-80">{new Intl.DateTimeFormat("en-AU", { weekday: "short" }).format(d)}</span>
                    <span className="text-base font-extrabold tabular-nums">{d.getDate()}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div aria-live="polite">
            {slots.isLoading ? (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4" aria-busy="true" aria-label="Loading times">
                {Array.from({ length: 8 }, (_, i) => (
                  <div key={i} className="h-11 animate-pulse rounded-full bg-[var(--e-surface)]" />
                ))}
              </div>
            ) : slots.isError ? (
              <p className="m-0 py-4 text-center text-sm text-[var(--e-muted)]">
                {(slots.error as Error).message}{" "}
                <button type="button" onClick={() => void slots.refetch()} className="border-0 bg-transparent p-0 font-bold text-[var(--e-text)] underline">
                  Try again
                </button>
              </p>
            ) : times.length === 0 ? (
              <p className="m-0 rounded-xl bg-[var(--e-surface)] px-4 py-6 text-center text-sm text-[var(--e-muted)]">No times left on this day. Try another date.</p>
            ) : (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4" role="group" aria-label="Times">
                {times.map((t) => (
                  <button key={t} type="button" aria-pressed={slot === t} onClick={() => setSlot(t)} className={`${chip(slot === t)} tabular-nums`}>
                    {timeText(t)}
                  </button>
                ))}
              </div>
            )}
          </div>
          <p className="m-0 text-xs text-[var(--e-muted)]">Times are shown in your time zone ({timezone.replace(/_/g, " ")}).</p>

          <button type="button" disabled={!slot} onClick={() => go("details")} className={btn}>
            Continue
          </button>
        </div>
      ) : null}

      {step === "details" && service && slot ? (
        <form onSubmit={submitDetails} className="flex flex-col gap-3.5" noValidate={false}>
          <p className="m-0 rounded-xl bg-[var(--e-surface)] px-3.5 py-2.5 text-[13px]">
            <strong>{service.name}</strong> · {dateText(slot)} at {timeText(slot)}
          </p>
          <div>
            <label htmlFor="e-name" className={label}>
              Full name
            </label>
            <input
              id="e-name"
              required
              minLength={2}
              maxLength={80}
              autoComplete="name"
              value={details.name}
              onChange={(e) => setDetails({ ...details, name: e.target.value })}
              aria-invalid={error?.field === "name"}
              className={input}
            />
          </div>
          <div>
            <label htmlFor="e-email" className={label}>
              Email
            </label>
            <input
              id="e-email"
              type="email"
              required
              maxLength={120}
              autoComplete="email"
              value={details.email}
              onChange={(e) => setDetails({ ...details, email: e.target.value })}
              aria-invalid={error?.field === "email"}
              className={input}
            />
          </div>
          <div>
            <label htmlFor="e-phone" className={label}>
              Mobile number
            </label>
            <input
              id="e-phone"
              type="tel"
              required
              maxLength={20}
              autoComplete="tel"
              value={details.phone}
              onChange={(e) => setDetails({ ...details, phone: e.target.value })}
              aria-invalid={error?.field === "phone"}
              className={input}
            />
          </div>
          <p className="m-0 text-xs leading-5 text-[var(--e-muted)]">
            Your confirmation goes to this email. Bookings are made through What&apos;s Happening Australia under its{" "}
            <a href={`${data.site_url}/terms-and-conditions`} target="_blank" rel="noopener" className="text-[var(--e-text)] underline">
              terms
            </a>{" "}
            and{" "}
            <a href={`${data.site_url}/privacy-policy`} target="_blank" rel="noopener" className="text-[var(--e-text)] underline">
              privacy policy
            </a>
            .
          </p>
          <button type="submit" disabled={busy} className={btn}>
            {busy ? "Holding your time…" : "Continue"}
          </button>
        </form>
      ) : null}

      {step === "pay" && service && hold && quote ? (
        <div className="flex flex-col gap-3.5">
          <Countdown until={hold.until} onEnd={holdEnded} />
          <dl className="m-0 flex flex-col gap-2 rounded-xl border border-[var(--e-line)] px-4 py-3.5 text-sm">
            <div className="flex gap-3">
              <dt className="flex-1 font-bold">{service.name}</dt>
              <dd className="m-0 font-bold">{quote.amounts.total > 0 ? money(quote.amounts.total) : "Free"}</dd>
            </div>
            <div className="text-[13px] text-[var(--e-muted)]">
              {dateText(hold.start_time)} at {timeText(hold.start_time)}
              {service.open_ended ? "" : ` · ${lengthText(minutes)}`}
              {hold.items[0].quantity > 1 ? ` · ${hold.items[0].quantity} booked` : ""}
            </div>
            {quote.method === "card" ? (
              <>
                <div className="mt-1 flex gap-3 border-t border-[var(--e-line)] pt-2.5">
                  <dt className="flex-1">{quote.amounts.deposit ? "Deposit to pay now" : "To pay now"}</dt>
                  <dd className="m-0 font-bold">{money(quote.amounts.amount_due)}</dd>
                </div>
                {quote.amounts.due_at_venue ? (
                  <div className="flex gap-3 text-[var(--e-muted)]">
                    <dt className="flex-1">To pay at the venue</dt>
                    <dd className="m-0">{money(quote.amounts.due_at_venue)}</dd>
                  </div>
                ) : null}
              </>
            ) : quote.method === "venue" && quote.amounts.total > 0 ? (
              <div className="mt-1 flex gap-3 border-t border-[var(--e-line)] pt-2.5">
                <dt className="flex-1">To pay at the venue</dt>
                <dd className="m-0 font-bold">{money(quote.amounts.total)}</dd>
              </div>
            ) : null}
          </dl>

          {service.pay_methods.length > 1 && quote.amounts.total > 0 ? (
            <fieldset className="m-0 border-0 p-0">
              <legend className={label}>How to pay</legend>
              <div className="flex flex-wrap gap-2">
                <button type="button" aria-pressed={quote.method !== "venue"} disabled={busy} onClick={() => void changeMethod("card")} className={chip(quote.method !== "venue")}>
                  Pay now by card
                </button>
                <button type="button" aria-pressed={quote.method === "venue"} disabled={busy} onClick={() => void changeMethod("venue")} className={chip(quote.method === "venue")}>
                  Pay at the venue
                </button>
              </div>
            </fieldset>
          ) : null}

          {quote.request ? (
            <p className="m-0 text-[13px] leading-5 text-[var(--e-muted)]">
              {data.name} confirms each booking. {quote.method === "card" ? "Your card is only charged once they accept." : "You'll get an email when they accept."}
            </p>
          ) : null}

          {quote.method === "card" && quote.payment ? (
            <EmbedPayment
              key={quote.payment.client_secret}
              clientSecret={quote.payment.client_secret}
              amount={money(quote.amounts.amount_due)}
              billing={details}
              busy={busy}
              onPaid={() => void book()}
              onError={(message) => setError({ message, field: null })}
            />
          ) : (
            <button type="button" disabled={busy} onClick={() => void book()} className={btn}>
              {busy ? "Booking…" : quote.request ? "Send booking request" : "Confirm booking"}
            </button>
          )}
        </div>
      ) : null}

      {step === "done" && done && service ? (
        <div className="flex flex-col items-center gap-3 py-4 text-center">
          <span className="grid size-14 place-items-center rounded-full bg-[var(--e-surface)] text-[var(--e-ok)]">
            <Check size={28} aria-hidden="true" />
          </span>
          <p className="m-0 text-[15px] font-bold">
            {service.name}
            {slot ? ` · ${dateText(slot)} at ${timeText(slot)}` : ""}
          </p>
          <p className="m-0 max-w-sm text-sm leading-6 text-[var(--e-muted)]">
            {done.request
              ? `${data.name} will confirm your request. We'll email ${details.email.trim()} as soon as they do.`
              : `A confirmation is on its way to ${details.email.trim()}.`}
          </p>
          <p className="m-0 text-xs text-[var(--e-muted)]">Reference {done.id.slice(-8).toUpperCase()}</p>
          <button type="button" onClick={reset} className={`${btn} mt-2 max-w-60`}>
            Book another
          </button>
        </div>
      ) : null}
    </div>
  );
}
