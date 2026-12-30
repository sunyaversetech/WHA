"use client";

// "Contact us" on /support. Signed in: the request goes in under the account
// and shows up in "My requests". Signed out: name and email are asked for and
// the answer comes by email.

import { useId, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  BTN_OUTLINE,
  BTN_PRIMARY,
  CARD,
  CATEGORIES,
  INPUT,
  NAME_MAX,
  SUBJECT_MAX,
  SupportApiError,
  TEXT_MAX,
  useOpenTicket,
  type TicketCategory,
} from "./support-api";

type Field = "name" | "email" | "subject" | "category" | "message";
type Errors = Partial<Record<Field, string>>;

// In the order they appear, so the first one with a problem gets the focus.
const FIELDS: Field[] = ["name", "email", "subject", "category", "message"];

const EMAIL_RX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function FieldError({ id, children }: { id: string; children?: string }) {
  if (!children) return null;
  return (
    <span id={id} className="text-[13px] font-semibold text-red-700">
      {children}
    </span>
  );
}

export default function ContactForm() {
  const { data: session, status } = useSession();
  const signedIn = status === "authenticated";
  const user = session?.user as { name?: string | null; email?: string | null; mode?: string; business_name?: string | null } | undefined;
  const uid = useId();
  const open = useOpenTicket();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState<TicketCategory | "">("");
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [failed, setFailed] = useState<string | null>(null);
  const [done, setDone] = useState<{ number: string; email: string; signedIn: boolean } | null>(null);

  const doneRef = useRef<HTMLDivElement>(null);
  const failedRef = useRef<HTMLParagraphElement>(null);

  const id = (f: string) => `${uid}-${f}`;
  const describedBy = (f: Field, hint?: boolean) => [errors[f] ? id(`${f}-error`) : null, hint ? id(`${f}-hint`) : null].filter(Boolean).join(" ") || undefined;

  function check(): Errors {
    const e: Errors = {};
    if (!signedIn) {
      const n = name.trim();
      if (n.length < 2) e.name = "Add your name";
      else if (n.length > NAME_MAX) e.name = `Keep your name under ${NAME_MAX} characters`;
      if (!EMAIL_RX.test(email.trim())) e.email = "Add a valid email address";
    }
    const s = subject.trim();
    if (s.length < 3) e.subject = "Add a short subject";
    else if (s.length > SUBJECT_MAX) e.subject = `Keep the subject under ${SUBJECT_MAX} characters`;
    if (!category) e.category = "Choose what this is about";
    const m = message.trim();
    if (m.length < 2) e.message = "Write your message";
    else if (m.length > TEXT_MAX) e.message = `Keep your message under ${TEXT_MAX} characters`;
    return e;
  }

  function focusFirst(e: Errors) {
    const first = FIELDS.find((f) => e[f]);
    if (first) document.getElementById(id(first))?.focus();
  }

  function submit(ev: React.FormEvent) {
    ev.preventDefault();
    if (open.isPending || status === "loading") return;
    setFailed(null);
    const found = check();
    setErrors(found);
    if (Object.keys(found).length) {
      focusFirst(found);
      return;
    }
    const sentTo = signedIn ? (user?.email ?? "") : email.trim();
    open.mutate(
      {
        subject: subject.trim(),
        category: category as TicketCategory,
        message: message.trim(),
        ...(signedIn ? {} : { name: name.trim(), email: email.trim() }),
        website,
      },
      {
        onSuccess: (ticket) => {
          setDone({ number: ticket.number, email: sentTo, signedIn });
          setSubject("");
          setCategory("");
          setMessage("");
          requestAnimationFrame(() => doneRef.current?.focus());
        },
        onError: (err) => {
          const field = err instanceof SupportApiError ? (err.field as Field | null) : null;
          if (field && FIELDS.includes(field)) {
            const next = { [field]: err.message } as Errors;
            setErrors(next);
            focusFirst(next);
          } else {
            setFailed(err.message);
            requestAnimationFrame(() => failedRef.current?.focus());
          }
        },
      },
    );
  }

  if (done) {
    return (
      <div ref={doneRef} tabIndex={-1} role="status" className={cn(CARD, "flex flex-col items-start gap-3 outline-none")}>
        <h3 className="m-0 font-display text-xl font-bold text-wha-navy">We’ve got your request</h3>
        <p className="m-0 text-[15px] leading-relaxed text-wha-ink-2">
          Your ticket number is <strong className="font-label text-wha-navy">{done.number}</strong>.
          {done.email ? ` We’ve sent a confirmation to ${done.email}.` : ""}
        </p>
        <p className="m-0 text-[15px] leading-relaxed text-wha-ink-2">
          {done.signedIn
            ? "We’ll reply here and by email. You can follow it under “My requests” on this page."
            : "We’ll reply by email. If you need to add something, send a new request and quote your ticket number."}
        </p>
        <button type="button" className={BTN_OUTLINE} onClick={() => setDone(null)}>
          Send another request
        </button>
      </div>
    );
  }

  const left = TEXT_MAX - message.trim().length;

  return (
    <form onSubmit={submit} noValidate className={cn(CARD, "flex flex-col gap-5")} aria-busy={open.isPending}>
      {signedIn ? (
        <div className="flex flex-col gap-1.5">
          <label htmlFor={id("email")} className="text-sm font-bold text-wha-navy">
            Your email
          </label>
          <input
            id={id("email")}
            type="email"
            value={user?.email ?? ""}
            readOnly
            aria-describedby={id("email-hint")}
            className={cn(INPUT, "h-[52px]")}
          />
          <span id={id("email-hint")} className="text-[13px] text-wha-muted">
            {user?.name ? `Sending as ${user.name}` : "Sending from your account"}
            {user?.mode === "business" && user.business_name ? `, for ${user.business_name}` : ""}. This is your account email and can’t be changed here.
          </span>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={id("name")} className="text-sm font-bold text-wha-navy">
              Your name
            </label>
            <input
              id={id("name")}
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="name"
              maxLength={NAME_MAX}
              required
              aria-invalid={!!errors.name}
              aria-describedby={describedBy("name")}
              className={cn(INPUT, "h-[52px]")}
            />
            <FieldError id={id("name-error")}>{errors.name}</FieldError>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={id("email")} className="text-sm font-bold text-wha-navy">
              Your email
            </label>
            <input
              id={id("email")}
              type="email"
              inputMode="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              maxLength={254}
              required
              aria-invalid={!!errors.email}
              aria-describedby={describedBy("email", true)}
              className={cn(INPUT, "h-[52px]")}
            />
            <FieldError id={id("email-error")}>{errors.email}</FieldError>
            <span id={id("email-hint")} className="text-[13px] text-wha-muted">
              We’ll reply to this address.
            </span>
          </div>
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <label htmlFor={id("category")} className="text-sm font-bold text-wha-navy">
          What is it about?
        </label>
        <select
          id={id("category")}
          value={category}
          onChange={(e) => setCategory(e.target.value as TicketCategory | "")}
          required
          aria-invalid={!!errors.category}
          aria-describedby={describedBy("category")}
          className={cn(INPUT, "h-[52px]")}>
          <option value="">Choose one</option>
          {CATEGORIES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
        <FieldError id={id("category-error")}>{errors.category}</FieldError>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={id("subject")} className="text-sm font-bold text-wha-navy">
          Subject
        </label>
        <input
          id={id("subject")}
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          maxLength={SUBJECT_MAX}
          required
          autoComplete="off"
          aria-invalid={!!errors.subject}
          aria-describedby={describedBy("subject")}
          className={cn(INPUT, "h-[52px]")}
        />
        <FieldError id={id("subject-error")}>{errors.subject}</FieldError>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={id("message")} className="text-sm font-bold text-wha-navy">
          Message
        </label>
        <textarea
          id={id("message")}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          rows={6}
          required
          aria-invalid={!!errors.message}
          aria-describedby={describedBy("message", true)}
          className={cn(INPUT, "resize-y py-3 leading-relaxed")}
        />
        <FieldError id={id("message-error")}>{errors.message}</FieldError>
        <span id={id("message-hint")} className={cn("text-[13px]", left < 0 ? "font-semibold text-red-700" : "text-wha-muted")}>
          {left < 0
            ? `Too long by ${-left} characters.`
            : "Tell us what happened. If it’s about a booking or tickets, include the booking reference or ticket code. Don’t include card numbers or passwords."}
        </span>
      </div>

      {/* Not for people: hidden from sight, the keyboard and screen readers. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>
          Website
          <input tabIndex={-1} autoComplete="off" name="website" value={website} onChange={(e) => setWebsite(e.target.value)} />
        </label>
      </div>

      {failed ? (
        <p ref={failedRef} tabIndex={-1} role="alert" className="m-0 rounded-2xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700 outline-none">
          {failed} Your message has not been sent.
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={open.isPending || status === "loading"} className={BTN_PRIMARY}>
          {open.isPending ? <Loader2 aria-hidden="true" size={18} className="animate-spin motion-reduce:animate-none" /> : null}
          {open.isPending ? "Sending…" : "Send message"}
        </button>
        <span className="text-[13px] text-wha-muted">You can’t attach files yet.</span>
      </div>
    </form>
  );
}
