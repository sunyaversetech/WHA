"use client";
// The business notifications drawer: the same data and behaviour as before
// (GET /api/notifications, PATCH /api/notifications/:id to mark read,
// replying to a review from its notification), in the 2026 style.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, Star } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useReplyReview } from "@/services/review.service";
import { ago } from "./format";
import { Btn, Drawer, Tabs, TextArea } from "./ui";

export type NotifItem = {
  _id: string;
  type: "appointment" | "review";
  title: string;
  body: string;
  is_read: boolean;
  created_at: string;
  related_id: string;
};

type Cat = "appointment" | "review";

function ReplyBox({ reviewId, onDone }: { reviewId: string; onDone: () => void }) {
  const [text, setText] = useState("");
  const { mutate, isPending } = useReplyReview();
  const submit = () => {
    const t = text.trim();
    if (!t) return;
    mutate(
      { id: reviewId, reply: t },
      {
        onSuccess: () => {
          toast.success("Reply posted");
          setText("");
          onDone();
        },
        onError: (error: any) => toast.error(error?.response?.data?.error || error?.message || "Failed to post reply"),
      },
    );
  };
  return (
    <div className="mt-2.5 flex flex-col gap-2">
      <TextArea label="Write a public reply" rows={2} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} />
      <div className="flex justify-end gap-2">
        <Btn size="sm" onClick={onDone}>
          Cancel
        </Btn>
        <Btn size="sm" variant="primary" disabled={isPending || !text.trim()} onClick={submit}>
          {isPending ? "Posting…" : "Post reply"}
        </Btn>
      </div>
    </div>
  );
}

export function BizNotifications({
  open,
  onClose,
  notifications,
  onMarkRead,
  businessSlug,
}: {
  open: boolean;
  onClose: () => void;
  notifications: NotifItem[];
  onMarkRead: (id: string) => void;
  businessSlug: string;
}) {
  const router = useRouter();
  const [cat, setCat] = useState<Cat>("appointment");
  const [replyId, setReplyId] = useState<string | null>(null);
  const list = notifications.filter((n) => n.type === cat);
  const unread = (c: Cat) => notifications.filter((n) => n.type === c && !n.is_read).length;

  const go = (n: NotifItem) => {
    if (!n.is_read) onMarkRead(n._id);
    if (n.type === "appointment") {
      onClose();
      router.push(`/dashboard/bookings?bookingId=${n.related_id}`);
    } else if (n.type === "review") {
      onClose();
      router.push(businessSlug ? `/businesses/${businessSlug}#review-${n.related_id}` : "/dashboard/reviews");
    }
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Notifications"
      avatar={
        <span aria-hidden="true" className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-[14px] bg-wha-ice text-wha-navy">
          <CalendarDays size={22} />
        </span>
      }
      subs={["New bookings and reviews for your business"]}>
      <Tabs
        label="Notification type"
        value={cat}
        onSelect={setCat}
        items={[
          { value: "appointment", label: "Bookings", count: unread("appointment") || null },
          { value: "review", label: "Reviews", count: unread("review") || null },
        ]}
      />
      {list.length === 0 ? (
        <p className="m-0 py-10 text-center text-sm text-wha-muted">No notifications yet.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {list.map((n) => (
            <li
              key={n._id}
              className={cn(
                "rounded-xl border px-4 py-3",
                n.is_read ? "border-[#EDF0F6] bg-white" : "border-wha-line-2 bg-wha-ice-2",
              )}>
              <button type="button" onClick={() => go(n)} className="flex w-full items-start gap-3 text-left focus-visible:outline-2 focus-visible:outline-wha-blue">
                <span aria-hidden="true" className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-wha-navy text-white">
                  {n.type === "review" ? <Star size={14} /> : <CalendarDays size={14} />}
                  {!n.is_read ? <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white bg-wha-blue" /> : null}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex items-start gap-2">
                    <span className="flex-1 text-sm font-semibold text-wha-navy">
                      {n.title}
                      {!n.is_read ? <span className="sr-only"> (unread)</span> : null}
                    </span>
                    <span className="shrink-0 text-[11px] text-wha-muted">{ago(n.created_at)}</span>
                  </span>
                  <span className="text-[13px] leading-relaxed text-wha-ink-2">{n.body}</span>
                </span>
              </button>
              {n.type === "review" ? (
                replyId === n._id ? (
                  <ReplyBox reviewId={n.related_id} onDone={() => setReplyId(null)} />
                ) : (
                  <button
                    type="button"
                    onClick={() => setReplyId(n._id)}
                    className="ml-12 mt-1.5 text-xs font-semibold text-wha-blue-dark hover:underline">
                    Reply
                  </button>
                )
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </Drawer>
  );
}
