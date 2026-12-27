"use client";

import { useState } from "react";

// "Copy link" (design: post header). Uses the Web Share sheet on phones
// when available, otherwise copies the canonical URL.
export default function CopyLinkButton({ url, title, className = "" }: { url: string; title: string; className?: string }) {
  const [label, setLabel] = useState("Copy link");

  async function onClick() {
    try {
      if (typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches) {
        await navigator.share({ title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setLabel("Link copied");
    } catch (err) {
      // Closing the share sheet isn't a failure.
      if (err instanceof DOMException && err.name === "AbortError") return;
      setLabel("Copy failed");
    }
    window.setTimeout(() => setLabel("Copy link"), 2200);
  }

  return (
    <button type="button" onClick={onClick} aria-live="polite" className={className}>
      {label}
    </button>
  );
}
