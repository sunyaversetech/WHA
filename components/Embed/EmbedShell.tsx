"use client";
// The frame around the booking widget (/embed/:slug): its colours, the check
// of which website is showing it, the height it reports to that website, and
// the "Powered by" line. public/embed.js is the other half of the messages.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

type Parent =
  | { state: "checking" }
  /** Opened on its own, or previewed inside WHA. */
  | { state: "direct" }
  /** In a frame on a website the business allows. */
  | { state: "allowed"; origin: string; domain: string }
  | { state: "blocked"; domain: string | null };

type Ctx = {
  slug: string;
  parent: Parent;
  /** Tell the website showing the widget something. `open` messages carry nothing private and may go to any parent. */
  post: (message: Record<string, unknown>, open?: boolean) => void;
};

const EmbedContext = createContext<Ctx>({ slug: "", parent: { state: "checking" }, post: () => {} });
export const useEmbed = () => useContext(EmbedContext);

/** "https://www.Example.com:8080" to "example.com" (the form a business's list is kept in). */
function domainOf(origin: string): string | null {
  try {
    const u = new URL(origin);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    return host === "127.0.0.1" ? "localhost" : host;
  } catch {
    return null;
  }
}

/** What the browser itself says about the page this widget sits in. */
function detect(): string {
  if (window.parent === window) return "top";
  try {
    if (window.parent.location.origin === window.location.origin) return "same";
  } catch {
    // Another website: reading it is refused, which is the answer.
  }
  const ancestors = window.location.ancestorOrigins;
  if (ancestors && ancestors.length) return `origin:${ancestors[0]}`;
  if (document.referrer) {
    try {
      return `origin:${new URL(document.referrer).origin}`;
    } catch {
      // fall through
    }
  }
  return "unknown";
}
const noSubscribe = () => () => {};

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const ch = [n >> 16, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

const THEMES = {
  light: { bg: "#ffffff", surface: "#f5f7fb", text: "#0b1b33", muted: "#5a6a80", line: "#e2e8f0", primary: "#0b2545", danger: "#b42318", ok: "#146c3c" },
  dark: { bg: "#10161f", surface: "#1a2330", text: "#f2f5f9", muted: "#a3b0c2", line: "#2c3848", primary: "#f2f5f9", danger: "#ff9b8f", ok: "#7be0a4" },
} as const;

export default function EmbedShell({
  slug,
  theme,
  primary,
  popup,
  allowedDomains,
  siteUrl,
  children,
}: {
  slug: string;
  theme: "light" | "dark";
  primary: string | null;
  popup: boolean;
  allowedDomains: string[];
  siteUrl: string;
  children: React.ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const detected = useSyncExternalStore(noSubscribe, detect, () => "checking");
  // The website's own word (embed.js says hello): the browser stamps who sent it.
  const [hello, setHello] = useState<string | null>(null);
  const [waited, setWaited] = useState(false);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source !== window.parent || e.source === window) return;
      if (e.data && typeof e.data === "object" && e.data.type === "WHA_EMBED_HELLO") setHello(e.origin);
    };
    window.addEventListener("message", onMessage);
    const t = window.setTimeout(() => setWaited(true), 2500);
    return () => {
      window.removeEventListener("message", onMessage);
      window.clearTimeout(t);
    };
  }, []);

  const parent = useMemo<Parent>(() => {
    if (detected === "checking") return { state: "checking" };
    if (detected === "top" || detected === "same") return { state: "direct" };
    const origin = hello ?? (detected.startsWith("origin:") ? detected.slice(7) : null);
    if (!origin) return waited ? { state: "blocked", domain: null } : { state: "checking" };
    const domain = domainOf(origin);
    return domain && allowedDomains.includes(domain) ? { state: "allowed", origin, domain } : { state: "blocked", domain };
  }, [detected, hello, waited, allowedDomains]);

  const targetOrigin = parent.state === "allowed" ? parent.origin : null;
  const post = useCallback(
    (message: Record<string, unknown>, open = false) => {
      if (window.parent === window) return;
      const to = targetOrigin ?? (open || detected === "same" ? (detected === "same" ? window.location.origin : "*") : null);
      if (!to) return;
      window.parent.postMessage({ ...message, slug }, to);
    },
    [targetOrigin, detected, slug],
  );

  // Ask embed.js to say hello (it may have loaded before this page did), and
  // keep the frame as tall as the widget.
  useEffect(() => {
    post({ type: "WHA_EMBED_READY" }, true);
    const el = root.current;
    if (!el) return;
    let last = 0;
    const report = () => {
      const height = Math.ceil(el.getBoundingClientRect().height);
      if (height === last) return;
      last = height;
      post({ type: "WHA_EMBED_RESIZE", height }, true);
    };
    const ro = new ResizeObserver(report);
    ro.observe(el);
    report();
    return () => ro.disconnect();
  }, [post]);

  const t = THEMES[theme];
  const fill = primary ?? t.primary;
  const style = {
    "--e-bg": t.bg,
    "--e-surface": t.surface,
    "--e-text": t.text,
    "--e-muted": t.muted,
    "--e-line": t.line,
    "--e-danger": t.danger,
    "--e-ok": t.ok,
    "--e-primary": fill,
    "--e-on-primary": luminance(fill) > 0.45 ? "#0b1b33" : "#ffffff",
    background: "var(--e-bg)",
    color: "var(--e-text)",
    colorScheme: theme,
  } as React.CSSProperties;

  const value = useMemo(() => ({ slug, parent, post }), [slug, parent, post]);

  return (
    <EmbedContext.Provider value={value}>
      <div
        ref={root}
        data-wha-embed={popup ? "popup" : "inline"}
        style={style}
        className={popup ? "min-h-[100dvh] px-4 pb-4 pt-5 sm:px-6" : "rounded-2xl border border-[var(--e-line)] px-4 pb-4 pt-5 sm:px-6"}>
        {parent.state === "checking" ? (
          <div className="flex flex-col gap-3 py-6" aria-busy="true" aria-label="Loading">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-14 animate-pulse rounded-xl" style={{ background: "var(--e-surface)" }} />
            ))}
          </div>
        ) : parent.state === "blocked" ? (
          <div className="py-8 text-center">
            <p className="m-0 text-sm font-semibold">This website isn&apos;t set up to take bookings here.</p>
            <p className="m-0 mt-2 text-sm" style={{ color: "var(--e-muted)" }}>
              You can still book on What&apos;s Happening Australia.
            </p>
            <a
              href={`${siteUrl}/businesses/${encodeURIComponent(slug)}`}
              target="_blank"
              rel="noopener"
              className="mt-4 inline-flex min-h-11 items-center rounded-full px-5 text-sm font-bold no-underline"
              style={{ background: "var(--e-primary)", color: "var(--e-on-primary)" }}>
              Book on WHA
            </a>
          </div>
        ) : (
          children
        )}
        <p className="m-0 mt-5 text-center text-[11px]" style={{ color: "var(--e-muted)" }}>
          <a href={siteUrl} target="_blank" rel="noopener" className="no-underline hover:underline" style={{ color: "inherit" }}>
            Powered by What&apos;s Happening Australia
          </a>
        </p>
      </div>
      {popup ? <style dangerouslySetInnerHTML={{ __html: "body { overflow: auto !important; }" }} /> : null}
    </EmbedContext.Provider>
  );
}
