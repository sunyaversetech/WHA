"use client";

import "../site2026.css";
import { Suspense, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { useAuthModal } from "@/components/Auth/DialogLogin/use-auth-model";
import { useAskWha } from "../ask/use-ask-wha";
import { CITY_OPTIONS } from "../format";
import { ChevronDown, SearchIcon, Sparkle } from "../icons";

// The 2026 top bar: a floating glass pill with the logo, the city picker, the
// main nav, search, Ask WHA and the account button. One component for every
// public page and every screen size (the mobile bottom nav adds the rest on
// phones). The parts that read the URL (city, search text) sit in their own
// Suspense boundaries with plain fallbacks, so the bar — with its real links —
// is always in the server-rendered HTML.

const NAV = [
  { href: "/", label: "What’s On", match: (p: string) => p === "/" },
  {
    href: "/search",
    label: "Explore",
    match: (p: string) =>
      p.startsWith("/search") || p === "/events" || p === "/deals",
  },
  {
    href: "/for-businesses",
    label: "For businesses",
    match: (p: string) => p.startsWith("/for-businesses"),
  },
];

// Pages where picking a city changes the list in place; anywhere else a
// city pick takes you to What's On for that city.
const LIST_PATHS = ["/", "/search", "/events", "/deals"];

function initials(name?: string | null) {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "Me";
}

function CityButtonFallback() {
  return (
    <span className="flex h-10 items-center gap-1.5 rounded-full border-[1.5px] border-[#E3E9F2] bg-white px-3 text-sm font-bold text-wha-navy">
      <span aria-hidden="true" className="h-2 w-2 rounded-full bg-wha-blue" />
      Australia
    </span>
  );
}

function CityPicker() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const city = searchParams.get("city") || "";
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const choose = (next: string) => {
    setOpen(false);
    try {
      if (next) localStorage.setItem("preferredCity", next);
      else localStorage.removeItem("preferredCity");
    } catch {}
    const onList = LIST_PATHS.includes(pathname);
    const params = new URLSearchParams(onList ? searchParams.toString() : "");
    for (const k of ["lat", "lng", "radius", "swLat", "swLng", "neLat", "neLng"]) params.delete(k);
    if (next) params.set("city", next);
    else params.delete("city");
    const qs = params.toString();
    router.push(`${onList ? pathname : "/"}${qs ? `?${qs}` : ""}`, { scroll: false });
  };

  const label = city || "Australia";
  const options = [{ value: "", label: "All of Australia" }, ...CITY_OPTIONS.map((c) => ({ value: c, label: c }))];

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`City: ${label}`}
        className="s26-lift flex h-10 items-center gap-1.5 rounded-full border-[1.5px] border-[#E3E9F2] bg-white px-3 text-sm font-bold text-wha-navy">
        <span aria-hidden="true" className="h-2 w-2 rounded-full bg-wha-blue" />
        <span className="max-w-[96px] truncate">{label}</span>
        <ChevronDown />
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Choose a city"
          className="s26-pop absolute left-0 top-[52px] z-[1001] flex w-60 flex-col gap-0.5 rounded-[18px] border border-[#E8EDF5] bg-white p-2 shadow-[0_20px_50px_rgba(5,30,58,0.16)]">
          {options.map((o) => {
            const on = o.value === city;
            return (
              <button
                key={o.label}
                type="button"
                role="menuitemradio"
                aria-checked={on}
                onClick={() => choose(o.value)}
                className={`flex h-10 w-full items-center gap-2 rounded-[10px] border-0 px-3 text-left text-sm font-semibold text-wha-navy ${
                  on ? "bg-wha-ice-2" : "bg-transparent hover:bg-wha-page"
                }`}>
                {o.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function SearchBox({ initial = "" }: { initial?: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [q, setQ] = useState(initial);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    const text = q.trim();
    if (text) params.set("search", text);
    for (const k of ["city", "lat", "lng", "radius", "tab"]) {
      const v = searchParams.get(k);
      if (v) params.set(k, v);
    }
    const qs = params.toString();
    router.push(`/search${qs ? `?${qs}` : ""}`);
  };

  return (
    <form role="search" onSubmit={submit} className="relative min-w-0 flex-1">
      <label htmlFor="s26-site-search" className="sr-only">
        Search events, services and places
      </label>
      <SearchIcon className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-wha-muted" />
      <input
        id="s26-site-search"
        type="search"
        placeholder="Search what’s on"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        className="h-11 w-full rounded-full border-[1.5px] border-[#E3E9F2] bg-[#F7F9FE] pl-11 pr-4 text-[15px] text-wha-navy outline-none placeholder:text-wha-muted focus:border-wha-blue"
      />
    </form>
  );
}

function SearchBoxWithParams() {
  const searchParams = useSearchParams();
  const initial = searchParams.get("search") || searchParams.get("service") || "";
  // Re-mount when the URL's search text changes so the box shows it.
  return <SearchBox key={initial} initial={initial} />;
}

function AccountButton() {
  const { data: session, status } = useSession();
  const { onOpen } = useAuthModal();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!session) {
    return (
      <button
        type="button"
        onClick={onOpen}
        aria-busy={status === "loading"}
        className="s26-lift h-[46px] shrink-0 rounded-full border-0 bg-wha-navy px-4 text-sm font-bold text-white md:px-5">
        Sign in
      </button>
    );
  }

  const isBusiness = session.user?.category === "business";
  const links = isBusiness
    ? [
        { href: "/dashboard/calendar", label: "Dashboard" },
        { href: "/dashboard/businesses", label: "My businesses" },
      ]
    : [
        { href: "/dashboard", label: "Your account" },
        { href: "/activity", label: "My activity" },
        { href: "/dashboard/businesses", label: "My businesses" },
      ];

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Your account"
        className="s26-lift h-[46px] w-[46px] rounded-full border-0 bg-wha-navy text-sm font-bold text-white">
        {initials(session.user?.name)}
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Account"
          className="s26-pop absolute right-0 top-[56px] z-[1001] flex w-56 flex-col gap-0.5 rounded-[18px] border border-[#E8EDF5] bg-white p-2 shadow-[0_20px_50px_rgba(5,30,58,0.16)]">
          {links.map((l) => (
            <Link
              key={l.href}
              role="menuitem"
              href={l.href}
              onClick={() => setOpen(false)}
              className="flex h-10 items-center rounded-[10px] px-3 text-sm font-semibold text-wha-navy hover:bg-wha-page hover:text-wha-navy">
              {l.label}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export default function SiteHeader() {
  const pathname = usePathname();
  const openAsk = useAskWha((s) => s.openAsk);

  return (
    <>
      <header
        data-ui="header"
        className="fixed left-1/2 top-2.5 z-[1000] flex h-[58px] w-[min(1320px,calc(100%-20px))] -translate-x-1/2 items-center gap-2 rounded-full border border-white/70 bg-white/80 pl-3 pr-1.5 shadow-[0_10px_40px_rgba(5,30,58,0.10)] backdrop-blur-[18px] backdrop-saturate-[1.4] md:top-3.5 md:h-[66px] md:gap-3.5 md:pl-[18px] md:pr-2.5">
        <Link
          href="/"
          aria-label="What’s Happening Australia home"
          className="flex shrink-0 items-center gap-2.5 text-wha-navy hover:text-wha-navy">
          {/* A ready-sized 4 KB file served as is: the logo skips the image
              optimiser, so a slow or stuck optimisation can never leave the
              top bar blank or keep the page (and its tab) loading. */}
          <Image
            src="/wha/logo-mark.png"
            alt=""
            width={68}
            height={36}
            unoptimized
            priority
            className="h-8 w-auto md:h-9"
          />
          <span className="hidden font-display text-lg font-extrabold tracking-[-0.02em] xl:inline">
            What’s Happening
          </span>
        </Link>

        <Suspense fallback={<CityButtonFallback />}>
          <CityPicker />
        </Suspense>

        <nav aria-label="Main" className="hidden gap-0.5 lg:flex">
          {NAV.map((n) => {
            const cur = n.match(pathname);
            return (
              <Link
                key={n.href}
                href={n.href}
                aria-current={cur ? "page" : undefined}
                className="s26-nl flex h-11 items-center whitespace-nowrap px-3.5 text-[15px] font-bold text-wha-navy hover:text-wha-navy">
                {n.label}
              </Link>
            );
          })}
        </nav>

        <Suspense fallback={<SearchBox />}>
          <SearchBoxWithParams />
        </Suspense>

        <button
          type="button"
          onClick={() => openAsk()}
          aria-label="Ask WHA"
          className="s26-lift flex h-11 shrink-0 items-center gap-2 rounded-full border-0 bg-wha-ice-2 px-3 text-sm font-bold text-wha-navy md:px-4">
          <span className="flex text-wha-blue">
            <Sparkle />
          </span>
          <span className="hidden lg:inline">Ask WHA</span>
        </button>

        <AccountButton />
      </header>

      {/* Page-scroll progress line (only where the browser supports
         scroll-driven animation; elsewhere it stays hidden). */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 z-[1001] h-[3px]">
        <div className="s26-progress h-[3px] bg-wha-blue" />
      </div>

      {/* Takes the header's space in the page flow, so content never sits
         under it. Pages with a full-bleed hero pull themselves up under
         the floating bar with a matching negative margin (see
         HEADER_OFFSET_CLASS). */}
      <div aria-hidden="true" className="h-[78px] md:h-[94px]" />
    </>
  );
}
