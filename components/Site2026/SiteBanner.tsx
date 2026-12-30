"use client";

// The website banner: a short message an admin sets in the console (Platform
// settings → Feature switches → Website banner message). It sits just under
// the floating header as an overlay, so the page never moves when it appears,
// and renders nothing when no message is set. A visitor can close it; it
// stays closed for that message until the browser tab is closed.

import { useEffect, useState } from "react";
import { Info, TriangleAlert, X } from "lucide-react";

type Banner = { text: string; tone: "info" | "warning" };

const CLOSED_KEY = "wha-site-banner-closed";

export default function SiteBanner() {
  const [banner, setBanner] = useState<Banner | null>(null);

  useEffect(() => {
    let stale = false;
    fetch("/api/public/site-config", { headers: { Accept: "application/json" } })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        const b = json?.data?.banner;
        if (stale || !b || typeof b.text !== "string" || !b.text.trim()) return;
        let closed: string | null = null;
        try {
          closed = sessionStorage.getItem(CLOSED_KEY);
        } catch {
          // Storage can be blocked; the banner then simply shows.
        }
        if (closed !== b.text) setBanner({ text: b.text, tone: b.tone === "warning" ? "warning" : "info" });
      })
      .catch(() => {
        // No banner if the settings can't be read.
      });
    return () => {
      stale = true;
    };
  }, []);

  if (!banner) return null;
  const warning = banner.tone === "warning";
  const Icon = warning ? TriangleAlert : Info;

  function close() {
    try {
      sessionStorage.setItem(CLOSED_KEY, banner!.text);
    } catch {
      // Closed for this page view only.
    }
    setBanner(null);
  }

  return (
    <div
      role={warning ? "alert" : "status"}
      className={`fixed left-1/2 top-[74px] z-[999] flex w-[min(880px,calc(100%-20px))] -translate-x-1/2 items-start gap-2.5 rounded-2xl border px-3.5 py-2 text-[13px] font-semibold leading-5 shadow-[0_10px_30px_rgba(5,30,58,0.12)] md:top-[88px] md:text-sm print:hidden ${
        warning ? "border-[#F3D9A4] bg-[#FFF4E0] text-[#6B3F00]" : "border-[#CFE0FA] bg-[#EEF4FF] text-[#051E3A]"
      }`}>
      <Icon aria-hidden="true" size={17} className="mt-[1px] shrink-0" />
      <span className="min-w-0 flex-1 break-words">{banner.text}</span>
      <button
        type="button"
        onClick={close}
        aria-label="Close this message"
        className="-mr-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-full hover:bg-black/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3771DB]">
        <X aria-hidden="true" size={15} strokeWidth={2.4} />
      </button>
    </div>
  );
}
