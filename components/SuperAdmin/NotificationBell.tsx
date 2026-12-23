"use client";
import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, BriefcaseBusiness, CheckCheck } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { cn } from "@/lib/utils";

// The super admins' notifications (e.g. a business asking to be verified). They
// stay in the list; read ones are just no longer highlighted.

type AdminNotif = {
  id: string;
  kind: string;
  title: string;
  body: string;
  business_id: string | null;
  href: string | null;
  created_at: string;
  is_read: boolean;
};

type Feed = { data: AdminNotif[]; unread_count: number };

const KEY = ["super-admin", "notifications"] as const;
const POLL_MS = 60_000;

export default function NotificationBell() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();
  const box = useRef<HTMLDivElement>(null);

  const query = useQuery({
    queryKey: KEY,
    queryFn: async (): Promise<Feed> => {
      const res = await fetch("/api/super-admin/notifications", { cache: "no-store" });
      if (!res.ok) throw new Error(`Notifications: ${res.status}`);
      return res.json();
    },
    refetchInterval: POLL_MS,
    refetchOnWindowFocus: true,
  });
  const items = query.data?.data ?? [];
  const unread = query.data?.unread_count ?? 0;

  // Close when clicking outside the panel.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const setRead = (match: (n: AdminNotif) => boolean) =>
    qc.setQueryData<Feed>(KEY, (f) =>
      f && {
        data: f.data.map((n) => (match(n) ? { ...n, is_read: true } : n)),
        unread_count: f.data.filter((n) => !n.is_read && !match(n)).length,
      },
    );

  const markRead = async (id: string) => {
    setRead((n) => n.id === id);
    await fetch(`/api/super-admin/notifications/${id}`, { method: "PATCH" }).catch(() => null);
    void qc.invalidateQueries({ queryKey: KEY });
  };

  const markAllRead = async () => {
    setRead(() => true);
    await fetch("/api/super-admin/notifications", { method: "PATCH" }).catch(() => null);
    void qc.invalidateQueries({ queryKey: KEY });
  };

  const openItem = (n: AdminNotif) => {
    if (!n.is_read) void markRead(n.id);
    setOpen(false);
    if (n.href) router.push(n.href);
  };

  return (
    <div ref={box} className="fixed top-4 right-6 z-50">
      <button
        type="button"
        onClick={() => {
          if (!open) void query.refetch();
          setOpen((o) => !o);
        }}
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        className="relative flex h-10 w-10 items-center justify-center rounded-full border bg-white shadow-sm hover:bg-gray-50 transition-colors">
        <Bell size={18} strokeWidth={1.75} />
        {unread > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-semibold flex items-center justify-center">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-[min(380px,calc(100vw-2rem))] max-h-[70vh] flex flex-col rounded-xl border bg-white shadow-xl overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b">
            <span className="text-sm font-semibold text-gray-900">Notifications</span>
            {unread > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="flex items-center gap-1 text-xs font-medium text-primary hover:underline">
                <CheckCheck size={14} />
                Mark all read
              </button>
            )}
          </div>
          <div className="flex-1 overflow-y-auto">
            {query.isPending ? (
              <p className="p-6 text-center text-sm text-gray-500">Loading…</p>
            ) : items.length === 0 ? (
              <p className="p-6 text-center text-sm text-gray-500">No notifications yet</p>
            ) : (
              items.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => openItem(n)}
                  className={cn(
                    "w-full text-left flex gap-3 px-4 py-3 border-b last:border-b-0 transition-colors",
                    n.is_read ? "bg-white hover:bg-gray-50" : "bg-blue-50/70 hover:bg-blue-50",
                  )}>
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gray-100 text-gray-700">
                    <BriefcaseBusiness size={16} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className={cn("text-sm text-gray-900", !n.is_read && "font-semibold")}>{n.title}</span>
                      {!n.is_read && <span className="h-2 w-2 rounded-full bg-blue-600" aria-label="unread" />}
                    </span>
                    <span className="block text-sm text-gray-600 leading-snug">{n.body}</span>
                    <span className="block mt-1 text-xs text-gray-400">
                      {formatDistanceToNow(new Date(n.created_at), { addSuffix: true })}
                    </span>
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
