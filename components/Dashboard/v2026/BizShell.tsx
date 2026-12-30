"use client";
// The 2026 business dashboard frame: navy sidebar, white top bar (search,
// taking-bookings chip, New menu, notifications, account) and the page.
import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import { Bell, Menu, Plus, Search, X } from "lucide-react";
import { toast } from "sonner";
import Sidebar from "@/components/ResuableComponents/Sidebar";
import { cn } from "@/lib/utils";
import { type Pause, useBusinessDetail, usePauseBookings } from "./api";
import { BizNotifications, type NotifItem } from "./BizNotifications";
import { BizSearch } from "./BizSearch";
import { Btn, BtnLink, Notice } from "./ui";

const NEW_ITEMS = [
  { label: "New booking", href: "/dashboard/calendar" },
  { label: "Block time", href: "/dashboard/calendar" },
  { label: "New service", href: "/dashboard/services/add" },
  { label: "New event", href: "/dashboard/events/add-event" },
  { label: "New deal", href: "/dashboard/deals/new" },
  { label: "Add team member", href: "/dashboard/employees/add" },
];

/** Is this pause in force now (or starting later today, for "tomorrow")? */
export function pauseActive(p: Pause | null | undefined) {
  if (!p?.kind) return false;
  return !p.to || new Date(p.to).getTime() > Date.now();
}

export function pauseText(p: Pause) {
  if (p.kind === "indef") return "until you turn bookings back on";
  if (p.kind === "today") return "for the rest of today";
  if (p.kind === "tomorrow") return "tomorrow";
  return p.to
    ? `until ${new Date(p.to).toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}`
    : "for now";
}

type PauseChoice = "today" | "tomorrow" | "week" | "indef";
const PAUSE_OPTIONS: { value: PauseChoice; label: string }[] = [
  { value: "today", label: "Rest of today" },
  { value: "tomorrow", label: "Tomorrow" },
  { value: "week", label: "The next 7 days" },
  { value: "indef", label: "Until I turn it back on" },
];

function PauseDialog({ onClose }: { onClose: () => void }) {
  const [choice, setChoice] = useState<PauseChoice | null>(null);
  const pause = usePauseBookings();
  const firstRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    firstRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const go = () => {
    if (!choice) return;
    const now = new Date();
    const body =
      choice === "week"
        ? { kind: "custom" as const, from: now.toISOString(), to: new Date(now.getTime() + 7 * 86_400_000).toISOString() }
        : { kind: choice };
    pause.mutate(body, {
      onSuccess: () => {
        toast.success("Bookings paused");
        onClose();
      },
      onError: (e: Error) => toast.error(e.message),
    });
  };

  return (
    <>
      <div className="fixed inset-0 z-[70] bg-wha-navy/40" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pause-title"
        className="fixed left-1/2 top-1/2 z-[71] flex w-[min(480px,calc(100vw-24px))] -translate-x-1/2 -translate-y-1/2 flex-col gap-3.5 rounded-3xl bg-white p-6 shadow-[0_24px_60px_rgba(5,30,58,0.25)]">
        <div className="flex items-start gap-3">
          <div className="flex flex-1 flex-col gap-1">
            <h2 id="pause-title" className="m-0 font-display text-[22px] font-bold text-wha-navy">
              Pause bookings
            </h2>
            <p className="m-0 text-sm text-wha-ink-2">Your page stays visible. Existing bookings aren’t changed.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F2F5FA] text-wha-navy">
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div role="radiogroup" aria-label="Pause for" className="flex flex-col gap-2">
          {PAUSE_OPTIONS.map((o, i) => {
            const on = choice === o.value;
            return (
              <button
                key={o.value}
                ref={i === 0 ? firstRef : undefined}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setChoice(o.value)}
                className={cn(
                  "flex items-center gap-3 rounded-[14px] border-[1.5px] bg-white p-3.5 text-left text-[15px] font-semibold text-wha-navy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wha-blue",
                  on ? "border-wha-navy" : "border-[#E8EDF5]",
                )}>
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-5 w-5 shrink-0 rounded-full border-2",
                    on ? "border-wha-navy bg-wha-navy shadow-[inset_0_0_0_4px_#fff]" : "border-[#C9D3E3] bg-white",
                  )}
                />
                {o.label}
              </button>
            );
          })}
        </div>
        <div className="mt-1 flex gap-2.5">
          <Btn className="h-12 flex-1" onClick={onClose}>
            Cancel
          </Btn>
          <Btn variant="primary" className="h-12 flex-1" disabled={!choice || pause.isPending} onClick={go}>
            {pause.isPending ? "Pausing…" : "Pause bookings"}
          </Btn>
        </div>
      </div>
    </>
  );
}

function AccountMenu({ name, image, email }: { name: string; image?: string | null; email?: string | null }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  const ini = name.replace(/[^A-Za-z ]/g, "").split(" ").filter(Boolean).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label="Account"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((o) => !o)}
        className="flex h-[38px] w-[38px] items-center justify-center overflow-hidden rounded-full bg-wha-ice font-bold text-wha-navy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wha-blue">
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={image} alt="" className="h-full w-full object-cover" />
        ) : (
          <span className="text-xs">{ini || "?"}</span>
        )}
      </button>
      {open ? (
        <div role="menu" className="absolute right-0 top-12 z-50 flex w-64 flex-col rounded-[14px] border border-[#E8EDF5] bg-white p-1.5 shadow-[0_12px_32px_rgba(5,30,58,0.14)]">
          <div className="px-3 py-2.5">
            <p className="m-0 truncate text-sm font-semibold text-wha-navy">{name}</p>
            {email ? <p className="m-0 truncate text-xs text-wha-muted">{email}</p> : null}
          </div>
          <Link role="menuitem" href="/dashboard/settings" onClick={() => setOpen(false)} className="flex h-10 items-center rounded-[10px] px-3 text-sm font-semibold text-wha-navy hover:bg-[#F7F9FE]">
            Business settings
          </Link>
          <Link role="menuitem" href="/dashboard/businesses" onClick={() => setOpen(false)} className="flex h-10 items-center rounded-[10px] px-3 text-sm font-semibold text-wha-navy hover:bg-[#F7F9FE]">
            My businesses
          </Link>
          <Link role="menuitem" href="/" onClick={() => setOpen(false)} className="flex h-10 items-center rounded-[10px] px-3 text-sm font-semibold text-wha-navy hover:bg-[#F7F9FE]">
            Go to WHA
          </Link>
          <button role="menuitem" type="button" onClick={() => signOut({ callbackUrl: "/" })} className="flex h-10 items-center rounded-[10px] px-3 text-left text-sm font-semibold text-wha-navy hover:bg-[#F7F9FE]">
            Log out
          </button>
        </div>
      ) : null}
    </div>
  );
}

function NewMenu() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((o) => !o)}
        className="flex h-10 items-center gap-1.5 rounded-full bg-wha-navy px-3.5 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wha-blue sm:px-[18px]">
        <Plus size={16} strokeWidth={2.4} aria-hidden="true" />
        New
      </button>
      {open ? (
        <div role="menu" className="absolute right-0 top-12 z-50 flex w-[210px] flex-col rounded-[14px] border border-[#E8EDF5] bg-white p-1.5 shadow-[0_12px_32px_rgba(5,30,58,0.14)]">
          {NEW_ITEMS.map((i) => (
            <Link
              key={i.label}
              role="menuitem"
              href={i.href}
              onClick={() => setOpen(false)}
              className="flex h-10 items-center rounded-[10px] px-3 text-sm font-semibold text-wha-navy hover:bg-[#F7F9FE] focus-visible:outline-2 focus-visible:outline-wha-blue">
              {i.label}
            </Link>
          ))}
        </div>
      ) : null}
    </div>
  );
}

const slugify = (s?: string | null) => s?.toLowerCase().replace(/[^a-z0-9]/g, "") ?? "";

export default function BizShell({ children }: { children: React.ReactNode }) {
  const { data: session } = useSession();
  const { data: biz } = useBusinessDetail();
  const pathname = usePathname();
  const resume = usePauseBookings();
  const [navOpen, setNavOpen] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [showNotif, setShowNotif] = useState(false);
  const [showPause, setShowPause] = useState(false);
  const [notifications, setNotifications] = useState<NotifItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    const load = () => {
      fetch("/api/notifications")
        .then((res) => res.json())
        .then((json) => {
          setNotifications(json.data ?? []);
          setUnreadCount(json.unread_count ?? 0);
        })
        .catch(() => {});
    };
    load();
    const interval = setInterval(load, 30_000);
    return () => clearInterval(interval);
  }, []);

  const markRead = async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n._id === id ? { ...n, is_read: true } : n)));
    setUnreadCount((c) => Math.max(0, c - 1));
    await fetch(`/api/notifications/${id}`, { method: "PATCH" });
  };

  const closeNav = useCallback(() => setNavOpen(false), []);
  const closeSearch = useCallback(() => setShowSearch(false), []);
  const closeNotif = useCallback(() => setShowNotif(false), []);
  const closePause = useCallback(() => setShowPause(false), []);

  const displayName = session?.user?.name ?? session?.user?.business_name ?? "User";
  const businessSlug = biz?.slug || slugify(biz?.name ?? session?.user?.business_name);
  const canPause = biz ? biz.role !== "staff" : false;
  const paused = pauseActive(biz?.pause);

  // A new business is a draft until its owner finishes the profile and
  // requests verification; say so on every dashboard page until it is live.
  const onSetupPage = pathname.startsWith("/dashboard/setup");
  const setupLink = canPause ? (
    <BtnLink href="/dashboard/setup" size="sm">
      {biz?.status === "in_review" ? "View" : "Finish setup"}
    </BtnLink>
  ) : undefined;
  const setupNotice =
    biz?.status === "draft" ? (
      <Notice tone="amber" action={setupLink}>
        {biz.name} isn’t live yet. Finish its profile and request verification so clients can find it.
      </Notice>
    ) : biz?.status === "rejected" ? (
      <Notice tone="red" action={setupLink}>
        {biz.name} wasn’t approved. Update its profile and request verification again.
      </Notice>
    ) : biz?.status === "in_review" && !biz.legacy ? (
      <Notice tone="blue" action={setupLink}>
        {biz.name} is being reviewed. It goes live once it is approved.
      </Notice>
    ) : null;

  const doResume = () =>
    resume.mutate(null, {
      onSuccess: () => toast.success("Taking bookings again"),
      onError: (e: Error) => toast.error(e.message),
    });

  return (
    <div className="min-h-screen bg-[#F7F8FC] font-sans text-wha-navy">
      <Sidebar mobileOpen={navOpen} onClose={closeNav} />
      <div className="flex min-h-screen flex-col lg:ml-60">
        <header className="sticky top-0 z-30 flex h-[60px] shrink-0 items-center gap-2 border-b border-[#E8EDF5] bg-white px-3 sm:gap-3.5 sm:px-5 lg:px-7">
          <button
            type="button"
            onClick={() => setNavOpen(true)}
            aria-label="Open menu"
            className="flex h-10 w-10 items-center justify-center rounded-full border-[1.5px] border-wha-line text-wha-navy lg:hidden">
            <Menu size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setShowSearch(true)}
            className="hidden h-10 w-[min(360px,32vw)] items-center gap-2.5 rounded-full border-[1.5px] border-wha-line bg-white px-3.5 text-left text-sm text-wha-muted hover:border-wha-line-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wha-blue md:flex">
            <Search size={18} aria-hidden="true" />
            Search clients and bookings
          </button>
          <button
            type="button"
            onClick={() => setShowSearch(true)}
            aria-label="Search clients and bookings"
            className="flex h-10 w-10 items-center justify-center rounded-full border-[1.5px] border-wha-line text-wha-navy md:hidden">
            <Search size={18} aria-hidden="true" />
          </button>
          {biz && biz.booking_model !== "listed" ? (
            <button
              type="button"
              disabled={!canPause || resume.isPending}
              onClick={() => (paused ? doResume() : setShowPause(true))}
              aria-label={paused ? "Bookings paused. Resume bookings" : "Taking bookings. Pause bookings"}
              title={canPause ? undefined : "Only owners and admins can pause bookings"}
              className={cn(
                "flex h-9 items-center gap-2 rounded-full px-3 text-sm font-semibold disabled:cursor-default sm:px-3.5",
                paused ? "bg-[#FFF4E0] text-[#B26A00]" : "bg-[#E7F6EE] text-[#1C7A45]",
              )}>
              <span aria-hidden="true" className={cn("h-2 w-2 rounded-full", paused ? "bg-[#B26A00]" : "bg-[#1C9B52]")} />
              <span className="hidden sm:inline">{paused ? "Bookings paused" : "Taking bookings"}</span>
            </button>
          ) : null}
          <span className="flex-1" />
          <NewMenu />
          <button
            type="button"
            onClick={() => setShowNotif(true)}
            aria-label={unreadCount ? `Notifications, ${unreadCount} unread` : "Notifications"}
            className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-[1.5px] border-wha-line bg-white text-wha-navy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wha-blue">
            <Bell size={18} aria-hidden="true" />
            {unreadCount > 0 ? (
              <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 border-white bg-wha-blue px-1 text-[10px] font-bold text-white">
                {unreadCount > 9 ? "9+" : unreadCount}
              </span>
            ) : null}
          </button>
          <AccountMenu name={displayName} image={session?.user?.image} email={session?.user?.email} />
        </header>

        <main className="min-w-0 flex-1 px-4 py-5 lg:px-7 lg:py-6">
          {paused && biz?.pause ? (
            <div className="mb-5">
              <Notice
                tone="amber"
                action={
                  canPause ? (
                    <Btn size="sm" onClick={doResume} disabled={resume.isPending}>
                      Resume
                    </Btn>
                  ) : undefined
                }>
                Bookings are paused {pauseText(biz.pause)}. Clients can see your page but can’t book.
              </Notice>
            </div>
          ) : null}
          {setupNotice && !onSetupPage ? <div className="mb-5">{setupNotice}</div> : null}
          {children}
        </main>
      </div>

      <BizSearch open={showSearch} onClose={closeSearch} />
      <BizNotifications
        open={showNotif}
        onClose={closeNotif}
        notifications={notifications}
        onMarkRead={markRead}
        businessSlug={businessSlug}
      />
      {showPause ? <PauseDialog onClose={closePause} /> : null}
    </div>
  );
}
