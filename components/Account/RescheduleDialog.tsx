"use client";

// "Change time" for a service booking. Same behaviour as before the redesign:
// pick a day, load free times from /api/bookings/available-slots, then PATCH
// /api/bookings/user/[id] with action "reschedule".

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { BookingRecord } from "./booking-types";
import { fmtDuration, fmtTime } from "./booking-types";

function useAvailableSlots(
  serviceId: string,
  businessId: string,
  date: string,
  duration: number,
) {
  const [result, setResult] = useState<{ key: string; slots: string[] }>({
    key: "",
    slots: [],
  });
  const key = `${date}|${serviceId}|${businessId}|${duration}`;

  useEffect(() => {
    if (!date || !serviceId) return;
    let cancelled = false;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    fetch(
      `/api/bookings/available-slots?date=${date}&service_id=${serviceId}&business_id=${businessId}&timezone=${encodeURIComponent(tz)}&duration_minutes=${duration}`,
    )
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled) setResult({ key, slots: d.available_slots ?? [] });
      })
      .catch(() => {
        if (!cancelled) setResult({ key, slots: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [key, date, serviceId, businessId, duration]);

  const loading = !!date && !!serviceId && result.key !== key;
  return { slots: result.key === key ? result.slots : [], loading };
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function DatePicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (d: string) => void;
}) {
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const year = month.getFullYear();
  const mo = month.getMonth();
  const firstDay = new Date(year, mo, 1).getDay();
  const daysInMonth = new Date(year, mo + 1, 0).getDate();
  const cells: (number | null)[] = [
    ...Array(firstDay).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  const toISO = (day: number) =>
    `${year}-${String(mo + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const isCurrentMonth =
    year === today.getFullYear() && mo === today.getMonth();

  return (
    <div className="select-none">
      <div className="mb-3 flex items-center justify-between">
        <button
          type="button"
          aria-label="Previous month"
          disabled={isCurrentMonth}
          onClick={() => setMonth(new Date(year, mo - 1, 1))}
          className="flex h-9 w-9 items-center justify-center rounded-full text-wha-navy hover:bg-wha-ice-2 disabled:cursor-not-allowed disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue">
          <ChevronLeft className="h-[18px] w-[18px]" aria-hidden="true" />
        </button>
        <span className="text-sm font-bold" aria-live="polite">
          {MONTHS[mo]} {year}
        </span>
        <button
          type="button"
          aria-label="Next month"
          onClick={() => setMonth(new Date(year, mo + 1, 1))}
          className="flex h-9 w-9 items-center justify-center rounded-full text-wha-navy hover:bg-wha-ice-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue">
          <ChevronRight className="h-[18px] w-[18px]" aria-hidden="true" />
        </button>
      </div>
      <div className="mb-1 grid grid-cols-7 gap-0.5" aria-hidden="true">
        {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((d) => (
          <div
            key={d}
            className="py-1 text-center text-[11px] font-semibold text-wha-muted">
            {d}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-0.5">
        {cells.map((day, i) => {
          if (!day) return <div key={i} />;
          const iso = toISO(day);
          const past = new Date(year, mo, day) < today;
          const selected = iso === value;
          return (
            <button
              key={i}
              type="button"
              disabled={past}
              aria-pressed={selected}
              aria-label={new Date(year, mo, day).toLocaleDateString("en-AU", {
                weekday: "long",
                day: "numeric",
                month: "long",
              })}
              onClick={() => onChange(iso)}
              className={cn(
                "rounded-lg py-2 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue",
                past && "cursor-not-allowed text-wha-line-2",
                selected && "bg-wha-navy font-bold text-white",
                !past && !selected && "text-wha-navy hover:bg-wha-ice-2",
              )}>
              {day}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function RescheduleDialog({
  booking,
  onClose,
  onDone,
}: {
  booking: BookingRecord;
  onClose: () => void;
  onDone: () => void;
}) {
  const [date, setDate] = useState("");
  const [selectedSlot, setSelectedSlot] = useState("");
  const [saving, setSaving] = useState(false);

  const isNotFixed = booking.service_id?.duration_type === "not_fixed";
  const duration = booking.service_id?.base_duration ?? booking.duration;
  const { slots, loading } = useAvailableSlots(
    booking.service_id?._id ?? "",
    booking.business_id,
    date,
    duration,
  );

  const confirm = async () => {
    if (!selectedSlot) return;
    setSaving(true);
    try {
      const start = new Date(selectedSlot);
      // A not_fixed service blocks the rest of its (local) day rather than
      // a fixed number of minutes - mirrors the server-side lock/booking
      // logic in app/api/bookings/lock/route.ts.
      const end = isNotFixed
        ? new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1)
        : new Date(start.getTime() + duration * 60_000);
      const final_duration = Math.round(
        (end.getTime() - start.getTime()) / 60_000,
      );
      const res = await fetch(`/api/bookings/user/${booking._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reschedule",
          start_time: start.toISOString(),
          end_time: end.toISOString(),
          duration: final_duration,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Couldn't change the time");
      toast.success("Your booking has a new time");
      onDone();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] w-[calc(100%-32px)] max-w-[680px] overflow-y-auto rounded-[30px] border-0 bg-white p-6 font-sans text-wha-navy shadow-[0_40px_100px_rgba(3,19,39,0.35)] sm:max-w-[680px] sm:p-7">
        <div className="flex flex-col gap-1 pr-8">
          <DialogTitle className="font-display text-2xl font-extrabold">
            Change time
          </DialogTitle>
          <DialogDescription className="text-sm text-wha-ink-2">
            {booking.service_id?.name ?? "Service"} ·{" "}
            {isNotFixed ? "Flexible (full day)" : fmtDuration(duration)}
          </DialogDescription>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <div>
            <p className="mb-2.5 font-label text-[11px] font-semibold tracking-[2px] text-wha-muted uppercase">
              Pick a day
            </p>
            <div className="rounded-2xl border-[1.5px] border-wha-line p-4">
              <DatePicker
                value={date}
                onChange={(d) => {
                  setDate(d);
                  setSelectedSlot("");
                }}
              />
            </div>
          </div>

          <div>
            <p className="mb-2.5 font-label text-[11px] font-semibold tracking-[2px] text-wha-muted uppercase">
              {date ? "Free times" : "Then a time"}
            </p>
            {!date ? (
              <p className="flex h-[200px] items-center justify-center text-center text-sm text-wha-muted">
                Pick a day to see free times.
              </p>
            ) : loading ? (
              <p
                className="flex h-[200px] items-center justify-center text-sm text-wha-muted"
                aria-live="polite">
                Loading times…
              </p>
            ) : slots.length === 0 ? (
              <p className="flex h-[200px] items-center justify-center text-center text-sm text-wha-muted">
                No free times on this day. Try another day.
              </p>
            ) : (
              <div
                role="radiogroup"
                aria-label="Free times"
                className="grid max-h-[260px] grid-cols-2 gap-2 overflow-y-auto">
                {slots.map((slot) => {
                  const selected = slot === selectedSlot;
                  return (
                    <button
                      key={slot}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setSelectedSlot(slot)}
                      className={cn(
                        "h-11 rounded-xl border-[1.5px] text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue",
                        selected
                          ? "border-wha-navy bg-wha-navy font-bold text-white"
                          : "border-wha-line bg-white text-wha-navy hover:border-wha-navy",
                      )}>
                      {fmtTime(slot)}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            className="h-[52px] rounded-full border-[1.5px] border-wha-navy bg-white px-6 text-[15px] font-bold text-wha-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue focus-visible:ring-offset-2">
            Keep current time
          </button>
          <button
            type="button"
            disabled={!selectedSlot || saving}
            onClick={confirm}
            className="h-[52px] rounded-full bg-wha-navy px-6 text-[15px] font-bold text-white disabled:cursor-not-allowed disabled:bg-wha-line disabled:text-wha-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue focus-visible:ring-offset-2">
            {saving ? "Saving…" : "Confirm new time"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
