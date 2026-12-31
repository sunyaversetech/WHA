"use client";
// "Connect your calendar": subscribe Google Calendar, Apple Calendar or Outlook
// to a private WHA calendar address. Shared by the business calendar
// (endpoint .../businesses/:id/calendar-feed) and a person's bookings
// (endpoint /api/mobile/v1/me/calendar-feed). One way: WHA → their calendar.
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, RefreshCw, X } from "lucide-react";
import { toast } from "sonner";

type AppId = "google" | "apple" | "outlook";

type Feed = {
  ics_url: string;
  webcal_url: string;
  google_url: string;
  outlook_url: string;
  reachable: boolean;
  connected: AppId[];
  last_read_at: string | null;
};

async function call(endpoint: string, method: "GET" | "POST" | "DELETE"): Promise<Feed | null> {
  const res = await fetch(endpoint, { method, credentials: "same-origin" });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(json?.error?.message || "Something went wrong. Please try again.");
  return json?.data?.feed ?? null;
}

const APPS: { id: AppId; key: "google_url" | "webcal_url" | "outlook_url"; name: string; hint: string; mark: string; tint: string }[] = [
  { id: "google", key: "google_url", name: "Google Calendar", hint: "Opens Google Calendar to add it", mark: "G", tint: "#E8F0FE" },
  { id: "apple", key: "webcal_url", name: "Apple Calendar", hint: "iPhone, iPad and Mac", mark: "", tint: "#F1F3F6" },
  { id: "outlook", key: "outlook_url", name: "Outlook", hint: "Outlook.com and Microsoft 365", mark: "O", tint: "#E5F1FB" },
];

export default function ConnectCalendar({
  endpoint,
  what,
  privacy,
  onClose,
}: {
  endpoint: string;
  /** What shows up, e.g. "Your bookings". */
  what: string;
  /** Who can see it once shared, e.g. customer names. */
  privacy: string;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const key = ["calendar-feed", endpoint];
  const [adding, setAdding] = useState<AppId | null>(null);
  const feed = useQuery({
    queryKey: key,
    queryFn: () => call(endpoint, "GET"),
    retry: false,
    staleTime: 60_000,
    // Coming back from the calendar app: see whether it has read the calendar.
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
    refetchInterval: (q) => (adding && !q.state.data?.connected.includes(adding) ? 5000 : false),
  });
  const reset = useMutation({
    mutationFn: () => call(endpoint, "POST"),
    onSuccess: (data) => {
      qc.setQueryData(key, data);
      setAdding(null);
      toast.success("New calendar address made. Add it to your calendar app again.");
    },
    onError: (err: Error) => toast.error(err.message),
  });
  const [copied, setCopied] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const copy = async () => {
    if (!feed.data) return;
    try {
      await navigator.clipboard.writeText(feed.data.ics_url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Couldn’t copy. Select the address and copy it by hand.");
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[rgba(5,30,58,0.45)] sm:items-center sm:p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="connect-calendar-title"
        className="flex max-h-[92dvh] w-full flex-col overflow-y-auto rounded-t-3xl bg-white p-5 font-sans text-wha-navy shadow-2xl sm:max-w-[480px] sm:rounded-3xl sm:p-6">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 id="connect-calendar-title" className="m-0 font-display text-xl font-bold text-wha-navy">
              Connect your calendar
            </h2>
            <p className="m-0 mt-1 text-sm leading-5 text-wha-muted">
              {what} will show in your own calendar app and stay up to date on their own.
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-wha-line text-wha-navy hover:bg-wha-ice-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wha-blue">
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {feed.isPending ? (
          <div className="mt-5 flex flex-col gap-2.5" aria-busy="true">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-[62px] animate-pulse rounded-2xl bg-wha-ice-2" />
            ))}
          </div>
        ) : feed.isError || !feed.data ? (
          <div role="alert" className="mt-5 rounded-2xl bg-[#FDECEC] px-4 py-3 text-sm font-semibold text-[#8A1C1C]">
            {(feed.error as Error | null)?.message ?? "We couldn’t load your calendar address."}
            <button type="button" onClick={() => feed.refetch()} className="ml-2 underline">
              Try again
            </button>
          </div>
        ) : (
          <>
            {!feed.data.reachable ? (
              <p role="status" className="m-0 mt-5 rounded-2xl bg-[#FFF3DC] px-4 py-3 text-sm leading-5 text-[#7A4B00]">
                <strong className="font-semibold">This copy of WHA is running on a private address.</strong> Calendar apps can’t reach it, so
                they’ll say the URL is invalid. Connect your calendar from the live WHA website instead.
              </p>
            ) : null}
            <ul className="m-0 mt-5 flex list-none flex-col gap-2.5 p-0">
              {APPS.map((app) => {
                const connected = feed.data!.connected.includes(app.id);
                const link = {
                  href: feed.data![app.key],
                  target: app.key === "webcal_url" ? undefined : "_blank",
                  rel: "noopener noreferrer",
                  onClick: () => setAdding(app.id),
                };
                const row = (
                  <>
                    <span
                      aria-hidden="true"
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl font-display text-base font-bold text-wha-navy"
                      style={{ background: app.tint }}>
                      {app.mark || (
                        <svg width="16" height="18" viewBox="0 0 16 18" fill="currentColor">
                          <path d="M13.2 9.56c-.02-2.02 1.65-2.99 1.73-3.04-.94-1.38-2.41-1.57-2.93-1.59-1.25-.13-2.44.73-3.07.73-.63 0-1.61-.71-2.65-.69-1.36.02-2.62.79-3.32 2.01-1.42 2.46-.36 6.1 1.02 8.1.67.97 1.48 2.07 2.53 2.03 1.02-.04 1.4-.66 2.63-.66 1.23 0 1.57.66 2.65.64 1.09-.02 1.79-.99 2.46-1.97.77-1.13 1.09-2.23 1.11-2.29-.02-.01-2.13-.82-2.16-3.27ZM11.18 3.6c.56-.68.94-1.62.83-2.56-.81.03-1.79.54-2.37 1.22-.52.6-.98 1.57-.85 2.49.9.07 1.82-.46 2.39-1.15Z" />
                        </svg>
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-semibold leading-5">{app.name}</span>
                      <span className="block text-sm leading-5 text-wha-muted">{connected ? "Your bookings are showing here" : app.hint}</span>
                    </span>
                  </>
                );
                return (
                  <li key={app.id}>
                    {connected ? (
                      <div className="flex items-center gap-3 rounded-2xl border border-[#BFE5CF] bg-[#F3FBF6] px-3.5 py-3 text-wha-navy">
                        {row}
                        <span className="flex shrink-0 flex-col items-end gap-0.5">
                          <span className="flex items-center gap-1 text-sm font-semibold text-[#145C34]">
                            <Check size={16} aria-hidden="true" />
                            Connected
                          </span>
                          <a {...link} aria-label={`Add to ${app.name} again`} className="text-sm text-wha-muted underline focus-visible:outline-2 focus-visible:outline-wha-blue">
                            Add again
                          </a>
                        </span>
                      </div>
                    ) : (
                      <a
                        {...link}
                        className="flex items-center gap-3 rounded-2xl border border-wha-line px-3.5 py-3 text-wha-navy no-underline transition-colors hover:border-wha-line-2 hover:bg-wha-ice-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wha-blue">
                        {row}
                        <span className="shrink-0 rounded-full bg-wha-navy px-3.5 text-sm font-semibold leading-8 text-white">Add</span>
                      </a>
                    )}
                  </li>
                );
              })}
            </ul>

            <div className="mt-5">
              <label htmlFor="calendar-feed-address" className="text-sm font-semibold text-wha-navy">
                Or copy the calendar address
              </label>
              <p className="m-0 mt-0.5 text-sm leading-5 text-wha-muted">
                Paste it into any calendar app that can subscribe to a calendar by URL.
              </p>
              <div className="mt-2 flex items-center gap-2">
                <input
                  id="calendar-feed-address"
                  readOnly
                  value={feed.data.ics_url}
                  onFocus={(e) => e.currentTarget.select()}
                  className="h-11 min-w-0 flex-1 rounded-xl border border-wha-line bg-[#F7F9FE] px-3 font-label text-xs text-wha-ink-2 focus-visible:outline-2 focus-visible:outline-wha-blue"
                />
                <button
                  type="button"
                  onClick={copy}
                  className="flex h-11 shrink-0 items-center gap-1.5 rounded-xl border-[1.5px] border-wha-navy bg-white px-3.5 text-sm font-semibold text-wha-navy hover:bg-wha-ice-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wha-blue">
                  {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
                  <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
                </button>
              </div>
            </div>

            <div className="mt-5 rounded-2xl bg-[#F7F9FE] px-4 py-3 text-sm leading-5 text-wha-ink-2">
              <p className="m-0">
                <strong className="font-semibold text-wha-navy">Good to know.</strong> Your calendar app checks WHA for
                changes on its own schedule, so a new booking can take from a few minutes to a few hours to appear. Changes
                you make in your calendar app don’t come back to WHA.
              </p>
              <p className="m-0 mt-2">
                <strong className="font-semibold text-wha-navy">Keep the address private.</strong> {privacy}
              </p>
              <div className="mt-2.5">
                {confirmReset ? (
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-wha-navy">Calendars using the old address will stop updating.</span>
                    <button
                      type="button"
                      disabled={reset.isPending}
                      onClick={() => reset.mutate(undefined, { onSettled: () => setConfirmReset(false) })}
                      className="rounded-full bg-[#B42318] px-3 text-sm font-semibold leading-8 text-white disabled:opacity-60">
                      {reset.isPending ? "Making…" : "Make new address"}
                    </button>
                    <button type="button" onClick={() => setConfirmReset(false)} className="text-sm font-semibold text-wha-navy underline">
                      Cancel
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="flex items-center gap-1.5 text-sm font-semibold text-wha-blue-dark underline focus-visible:outline-2 focus-visible:outline-wha-blue">
                    <RefreshCw size={14} aria-hidden="true" />
                    Shared it by mistake? Make a new address
                  </button>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
