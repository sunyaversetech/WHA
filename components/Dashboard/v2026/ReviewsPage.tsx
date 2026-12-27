"use client";
// Reviews (design: page "reviews"): what clients say on WHA, with replies.
// Data: GET /api/review?business_id=… and POST /api/review/reply/:id.
import { useState } from "react";
import { toast } from "sonner";
import { type BizReview, useBizId, useBizReviews, useBusinessDetail, useReplyToReview } from "./api";
import { ago } from "./format";
import { useNow } from "./hooks";
import {
  Avatar,
  Btn,
  ChipChoice,
  Drawer,
  ModeBox,
  Notice,
  PageHeader,
  Pill,
  RowSkeleton,
  SearchBox,
  StatGrid,
  StatTile,
  SubHeading,
  TableCard,
  Tabs,
  TextArea,
  td,
  th,
  theadRow,
  tr,
} from "./ui";

type Tab = "needs" | "replied";
const DAY = 86_400_000;
const stars = (n: number) => "★".repeat(Math.round(n)) + "☆".repeat(Math.max(0, 5 - Math.round(n)));
const who = (r: BizReview) => r.user?.name || "WHA member";

export default function ReviewsPage() {
  const now = useNow(300_000);
  const { data: biz } = useBusinessDetail();
  const { data, isPending, error } = useBizReviews();
  const [tab, setTab] = useState<Tab>("needs");
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  const all = data ?? [];
  const replied = all.filter((r) => r.replies?.length);
  const needs = all.filter((r) => !r.replies?.length);
  const recent = all.filter((r) => now - new Date(r.created_at).getTime() <= 30 * DAY);
  const avg = (xs: BizReview[]) => (xs.length ? xs.reduce((n, r) => n + (r.rating || 0), 0) / xs.length : 0);
  const overall = biz?.rating_avg ?? (all.length ? avg(all) : 0);

  const needle = q.trim().toLowerCase();
  const rows = (tab === "needs" ? needs : replied).filter(
    (r) => !needle || [who(r), r.comment ?? ""].some((v) => v.toLowerCase().includes(needle)),
  );
  const selected = all.find((r) => r._id === openId) ?? null;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Reviews" sub="What clients say on WHA" />

      <StatGrid>
        <StatTile k="Rating" loading={isPending && !biz} v={overall ? `★ ${overall.toFixed(1)}` : "—"} sub={`${biz?.review_count ?? all.length} reviews`} />
        <StatTile k="Last 30 days" loading={isPending} v={recent.length ? `★ ${avg(recent).toFixed(1)}` : "—"} sub={`${recent.length} review${recent.length === 1 ? "" : "s"}`} />
        <StatTile k="Reply rate" loading={isPending} v={all.length ? `${Math.round((replied.length / all.length) * 100)}%` : "—"} sub="Replies help your ranking" />
        <StatTile k="Waiting for reply" loading={isPending} v={String(needs.length)} sub="Reply within 3 days" />
      </StatGrid>

      <div className="flex flex-wrap items-center gap-3">
        <Tabs
          label="Show reviews"
          value={tab}
          onSelect={setTab}
          items={[
            { value: "needs", label: "Needs reply", count: isPending ? null : needs.length },
            { value: "replied", label: "Replied", count: isPending ? null : replied.length },
          ]}
        />
        <span className="hidden flex-1 md:block" />
        <SearchBox label="Search reviews" value={q} onChange={setQ} />
      </div>

      <TableCard
        label="Reviews"
        empty={
          error
            ? `We couldn’t load reviews. ${(error as Error).message}`
            : !isPending && rows.length === 0
              ? needle
                ? `No results for “${q}”.`
                : tab === "needs"
                  ? "You’re all caught up."
                  : "No replies yet."
              : undefined
        }>
        <thead>
          <tr className={theadRow}>
            <th className={th}>Client</th>
            <th className={th}>Rating</th>
            <th className={th}>Review</th>
            <th className={th}>When</th>
            <th className={th}>
              <span className="sr-only">Open</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {isPending ? (
            <RowSkeleton cols={5} />
          ) : (
            rows.map((r) => (
              <tr key={r._id} className={tr}>
                <td className={td}>
                  <span className="flex items-center gap-2.5">
                    <Avatar name={who(r)} image={r.user?.image} />
                    <span className="font-semibold text-wha-navy">{who(r)}</span>
                  </span>
                </td>
                <td className={`${td} tracking-[1px] text-wha-blue-dark`}>
                  <span aria-hidden="true">{stars(r.rating)}</span>
                  <span className="sr-only">{r.rating} out of 5 stars</span>
                </td>
                <td className={`${td} max-w-[420px] overflow-hidden text-ellipsis`}>{r.comment || "—"}</td>
                <td className={td}>{ago(r.created_at)}</td>
                <td className={`${td} text-right`}>
                  <Btn size="sm" onClick={() => setOpenId(r._id)} aria-label={`Open review from ${who(r)}`}>
                    View
                  </Btn>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </TableCard>

      {selected ? <ReviewDrawer key={selected._id} review={selected} businessName={biz?.name ?? "You"} onClose={() => setOpenId(null)} /> : null}
    </div>
  );
}

const STARTERS_GOOD = ["Thanks so much! See you next time.", "Thanks for the kind words, we appreciate you."];
const STARTERS_BAD = [
  "Sorry we let you down. Please message us so we can make it right.",
  "Thanks for the feedback. We’re working on this.",
];

function ReviewDrawer({ review, businessName, onClose }: { review: BizReview; businessName: string; onClose: () => void }) {
  const bizId = useBizId();
  const reply = useReplyToReview();
  const [mode, setMode] = useState(false);
  const [starter, setStarter] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [banner, setBanner] = useState<string | null>(null);
  const hasReply = !!review.replies?.length;
  // POST /api/review/reply/:id only accepts reviews saved under the business id.
  const canReply = String(review.business_id) === bizId;

  const post = () => {
    const t = text.trim();
    if (!t) return;
    reply.mutate(
      { reviewId: review._id, reply: t },
      {
        onSuccess: () => {
          setBanner("Reply posted.");
          setMode(false);
          setText("");
          toast.success("Reply posted");
        },
        onError: (e: Error) => toast.error(e.message),
      },
    );
  };

  return (
    <Drawer
      open
      onClose={onClose}
      title={`Review from ${who(review)}`}
      avatar={<Avatar name={who(review)} image={review.user?.image} size={52} />}
      pill={<Pill tone={hasReply ? "green" : "amber"}>{hasReply ? "Replied" : "Needs reply"}</Pill>}
      subs={[`${stars(review.rating)} · ${ago(review.created_at)}`]}
      footer={
        mode ? (
          <>
            <Btn onClick={() => setMode(false)}>Cancel</Btn>
            <Btn variant="primary" disabled={!text.trim() || reply.isPending} onClick={post}>
              {reply.isPending ? "Posting…" : "Post reply"}
            </Btn>
          </>
        ) : (
          <>
            <Btn onClick={onClose}>Done</Btn>
            {canReply ? (
              <Btn variant="primary" onClick={() => setMode(true)}>
                {hasReply ? "Add another reply" : "Reply"}
              </Btn>
            ) : null}
          </>
        )
      }>
      {banner ? <Notice tone="green">{banner}</Notice> : null}
      {!canReply ? (
        <Notice tone="amber">This review was saved under your page name, so a reply can’t be posted from here yet.</Notice>
      ) : null}
      {mode ? (
        <ModeBox title="Reply publicly" hint="Everyone can see your reply. Don’t share personal details. Up to 500 characters.">
          <ChipChoice
            label="Start from"
            options={(review.rating >= 4 ? STARTERS_GOOD : STARTERS_BAD).map((s) => ({ value: s, label: s }))}
            value={starter}
            onChange={(s) => {
              setStarter(s);
              setText(s);
            }}
          />
          <TextArea label="Your reply" maxLength={500} value={text} onChange={(e) => setText(e.target.value)} />
        </ModeBox>
      ) : null}
      <div className="flex flex-col gap-2">
        <SubHeading>Review</SubHeading>
        <div className="flex flex-col gap-1 rounded-xl bg-[#F7F8FC] px-3.5 py-3">
          <span className="text-xs font-bold text-wha-navy">
            {who(review)} <span className="font-medium text-wha-muted">· {ago(review.created_at)}</span>
          </span>
          <span className="text-sm leading-[21px] text-[#253247]">{review.comment || "No comment, rating only."}</span>
        </div>
        {review.replies?.map((r) => (
          <div key={r._id} className="flex flex-col gap-1 rounded-xl bg-wha-ice-2 px-3.5 py-3">
            <span className="text-xs font-bold text-wha-navy">
              {businessName} <span className="font-medium text-wha-muted">· {ago(r.created_at)}</span>
            </span>
            <span className="text-sm leading-[21px] text-[#253247]">{r.text}</span>
          </div>
        ))}
      </div>
    </Drawer>
  );
}
