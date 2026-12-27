"use client";
// "Search clients and bookings" from the top bar: GET /api/dashboard/search,
// as before, in a light dialog.
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, X } from "lucide-react";
import { dateTime } from "./format";
import { Avatar } from "./ui";

type SearchAppointment = {
  _id: string;
  start_time: string;
  status: string;
  service_id?: { name: string } | null;
  user_id?: { name: string; email: string; phone_number?: string } | null;
};
type SearchClient = { user_id: string; name: string; email: string; phone?: string; image?: string };

export function BizSearch({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [appointments, setAppointments] = useState<SearchAppointment[]>([]);
  const [clients, setClients] = useState<SearchClient[]>([]);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => inputRef.current?.focus(), 30);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(t);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => {
      setLoading(true);
      fetch(`/api/dashboard/search?q=${encodeURIComponent(query)}`)
        .then((res) => res.json())
        .then((json) => {
          setAppointments(json.data?.appointments ?? []);
          setClients(json.data?.clients ?? []);
        })
        .catch(() => {
          setAppointments([]);
          setClients([]);
        })
        .finally(() => setLoading(false));
    }, 250);
    return () => clearTimeout(timer);
  }, [open, query]);

  if (!open) return null;

  const go = (href: string) => {
    onClose();
    router.push(href);
  };

  return (
    <>
      <div className="fixed inset-0 z-[60] bg-wha-navy/40" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search clients and bookings"
        className="fixed left-1/2 top-[8vh] z-[61] flex max-h-[84vh] w-[min(720px,calc(100vw-24px))] -translate-x-1/2 flex-col overflow-hidden rounded-3xl bg-white shadow-[0_24px_60px_rgba(5,30,58,0.25)]">
        <div className="flex items-center gap-3 border-b border-[#EDF0F6] px-5 py-4">
          <Search size={20} aria-hidden="true" className="text-wha-muted" />
          <label className="flex-1">
            <span className="sr-only">Search by client name, mobile, email or booking reference</span>
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Client name, mobile, email or booking reference"
              className="w-full bg-transparent text-lg text-wha-navy outline-none placeholder:text-wha-muted"
            />
          </label>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F2F5FA] text-wha-navy">
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-6 overflow-y-auto p-5 md:grid-cols-2" aria-live="polite">
          <div className="flex flex-col gap-2">
            <h3 className="m-0 font-label text-xs font-semibold uppercase tracking-[1.2px] text-wha-muted">Upcoming bookings</h3>
            {loading ? (
              <p className="m-0 text-sm text-wha-muted">Searching…</p>
            ) : appointments.length === 0 ? (
              <p className="m-0 text-sm text-wha-muted">None found</p>
            ) : (
              appointments.map((a) => (
                <button
                  key={a._id}
                  type="button"
                  onClick={() => go(`/dashboard/bookings?bookingId=${a._id}`)}
                  className="flex items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-[#F7F9FE] focus-visible:outline-2 focus-visible:outline-wha-blue">
                  <Avatar name={a.user_id?.name ?? "?"} />
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-sm font-semibold text-wha-navy">
                      {a.service_id?.name || "Service"} · {a.user_id?.name || "Client"}
                    </span>
                    <span className="text-xs text-wha-muted">{dateTime(a.start_time)}</span>
                  </span>
                </button>
              ))
            )}
          </div>
          <div className="flex flex-col gap-2">
            <h3 className="m-0 font-label text-xs font-semibold uppercase tracking-[1.2px] text-wha-muted">
              {query ? "Clients" : "Recent clients"}
            </h3>
            {loading ? (
              <p className="m-0 text-sm text-wha-muted">Searching…</p>
            ) : clients.length === 0 ? (
              <p className="m-0 text-sm text-wha-muted">None found</p>
            ) : (
              clients.map((c) => (
                <button
                  key={c.user_id}
                  type="button"
                  onClick={() => go(`/dashboard/clients?client=${c.user_id}`)}
                  className="flex items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-[#F7F9FE] focus-visible:outline-2 focus-visible:outline-wha-blue">
                  <Avatar name={c.name} image={c.image} />
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-sm font-semibold text-wha-navy">{c.name}</span>
                    <span className="truncate text-xs text-wha-muted">
                      {c.email}
                      {c.phone ? ` · ${c.phone}` : ""}
                    </span>
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      </div>
    </>
  );
}
