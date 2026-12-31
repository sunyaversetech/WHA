"use client";
// The editor's live preview. The dashboard shows the site in a frame (same
// origin) and posts the unsaved document here as the business edits it;
// clicking a section tells the dashboard which one to open. In the editor's
// full screen view it acts like the live site instead: menu links scroll.
import { useEffect, useState } from "react";
import { cleanDoc } from "@/lib/site/doc";
import SiteRenderer from "./SiteRenderer";
import type { SiteData } from "./types";

export const PREVIEW_MESSAGES = {
  ready: "WHA_SITE_READY",
  draft: "WHA_SITE_DRAFT",
  select: "WHA_SITE_SELECT",
  mode: "WHA_SITE_MODE",
  escape: "WHA_SITE_ESCAPE",
} as const;

export default function PreviewHost({ data }: { data: SiteData }) {
  const [doc, setDoc] = useState(data.doc);
  const [selected, setSelected] = useState<string | null>(null);
  const [viewing, setViewing] = useState(false);
  const framed = typeof window !== "undefined" && window.parent !== window;

  useEffect(() => {
    if (window.parent === window) return;
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== window.parent) return;
      if (e.data?.type === PREVIEW_MESSAGES.mode) setViewing(e.data.viewing === true);
      if (e.data?.type !== PREVIEW_MESSAGES.draft) return;
      setDoc(cleanDoc(e.data.doc));
      const id = typeof e.data.selected === "string" ? e.data.selected : null;
      setSelected(id);
      if (id && e.data.scroll) {
        document.querySelector(`[data-section-id="${CSS.escape(id)}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    };
    // Key presses in the frame don't reach the dashboard, and Escape closes its full screen view.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") window.parent.postMessage({ type: PREVIEW_MESSAGES.escape }, window.location.origin);
    };
    window.addEventListener("message", onMessage);
    window.addEventListener("keydown", onKey);
    window.parent.postMessage({ type: PREVIEW_MESSAGES.ready }, window.location.origin);
    return () => {
      window.removeEventListener("message", onMessage);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  // In the editor, a click on a section opens it instead of following links.
  const onClickCapture = (e: React.MouseEvent) => {
    if (!framed) return;
    const target = e.target as HTMLElement;
    if (viewing) {
      const link = target.closest("a");
      const href = link?.getAttribute("href") ?? "";
      if (!link || link.target === "_blank") return;
      // Any other page would replace the preview. Scrolling here, rather than following #links, keeps Back working.
      e.preventDefault();
      if (href.length > 1 && href.startsWith("#")) document.getElementById(href.slice(1))?.scrollIntoView({ behavior: "smooth" });
      return;
    }
    const section = target.closest<HTMLElement>("[data-section-id]");
    if (target.closest("a")) e.preventDefault();
    if (section && !target.closest("[data-wha-embed], button, input, select, textarea, summary")) {
      window.parent.postMessage({ type: PREVIEW_MESSAGES.select, id: section.dataset.sectionId }, window.location.origin);
    }
  };

  return (
    <div onClickCapture={onClickCapture}>
      <SiteRenderer data={{ ...data, doc }} preview selected={viewing ? null : selected} />
    </div>
  );
}
