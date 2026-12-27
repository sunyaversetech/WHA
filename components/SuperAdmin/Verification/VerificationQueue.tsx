"use client";

// Business verification queue (design: "verify"). Lists businesses by review
// status from GET /api/super-admin/business and approves or rejects them with
// POST /api/super-admin/business/update-verify/[id].

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useAdminBusinesses, useBusinessDecision } from "../console/api";
import { Drawer } from "../console/Drawer";
import {
  ago,
  businessCategory,
  businessCity,
  businessStatus,
  shortDate,
  submittedAt,
} from "../console/format";
import type { AdminBusiness, BusinessStatus } from "../console/types";
import {
  Avatar,
  Btn,
  ChoiceChips,
  EmptyState,
  ErrorState,
  FilterTabs,
  LoadingState,
  NeedsBackend,
  Notice,
  PageHeader,
  SearchField,
  SectionLabel,
  Table,
  TableCard,
  Td,
  Th,
  THead,
  Tr,
  WhoCell,
  inputCls,
} from "../console/ui";
import { cn } from "@/lib/utils";

type Tab = "in_review" | "draft" | "live" | "rejected";

const TABS: { key: Tab; label: string }[] = [
  { key: "in_review", label: "Pending" },
  { key: "draft", label: "Still setting up" },
  { key: "live", label: "Approved" },
  { key: "rejected", label: "Rejected" },
];

type Check = { key: string; short: string; label: string; ok: boolean; detail: string };

/** What the business has filled in. These are presence checks, not verifications. */
function profileChecks(b: AdminBusiness): Check[] {
  const photos = (b.venue_images?.length ?? 0) + (b.portfolio_images?.length ?? 0) + (b.image ? 1 : 0);
  const takesBookings = (b.booking_model ?? "book") === "book";
  return [
    {
      key: "abn",
      short: "ABN",
      label: "ABN",
      ok: !!b.abn_number?.trim(),
      detail: b.abn_number?.trim() ? `ABN given: ${b.abn_number}. Not checked against the ABR automatically.` : "No ABN given.",
    },
    {
      key: "photos",
      short: "Photos",
      label: "Photos & description",
      ok: photos > 0 && !!b.about?.trim(),
      detail: `${photos} photo${photos === 1 ? "" : "s"} · ${b.about?.trim() ? "description added" : "no description"}.`,
    },
    {
      key: "contact",
      short: "Contact",
      label: "Contact details",
      ok: !!b.phone_number?.trim() && !!b.email?.trim(),
      detail: [b.phone_number ? `Phone ${b.phone_number}` : "No phone", b.email ? b.email : "no email"].join(" · "),
    },
    {
      key: "bank",
      short: "Payouts",
      label: "Payout account",
      ok: !takesBookings || !!b.payouts?.details_submitted,
      detail: !takesBookings
        ? "List only. No payouts needed."
        : b.payouts?.details_submitted
          ? `Stripe details submitted${b.payouts.payouts_enabled ? " · payouts enabled" : " · payouts not enabled yet"}.`
          : "Stripe payout details not submitted yet. Only needed before their first paid booking.",
    },
  ];
}

const REJECT_REASONS = [
  { value: "ABN missing or doesn’t match the business", label: "ABN doesn’t match" },
  { value: "We couldn’t confirm this is a real business", label: "Couldn’t confirm the business" },
  { value: "Photos or description need more detail", label: "Photos or description" },
  { value: "This business is against our listing rules", label: "Against our rules" },
];

function ChecksRow({ checks }: { checks: Check[] }) {
  return (
    <span className="flex gap-1">
      {checks.map((c) => (
        <span
          key={c.key}
          title={`${c.label}: ${c.ok ? "provided" : "missing"}`}
          className={cn(
            "inline-flex h-[22px] items-center whitespace-nowrap rounded-full px-[7px] text-[11px] font-semibold",
            c.ok ? "bg-[#E7F6EE] text-[#1C7A45]" : "bg-[#F1F4F9] text-wha-muted",
          )}>
          <span aria-hidden="true">{c.ok ? "✓ " : "– "}</span>
          {c.short}
          <span className="sr-only">{c.ok ? " provided" : " missing"}</span>
        </span>
      ))}
    </span>
  );
}

function ReviewDrawer({ business, onClose }: { business: AdminBusiness | null; onClose: () => void }) {
  const decide = useBusinessDecision();
  const [mode, setMode] = useState<"main" | "reject">("main");
  const [reason, setReason] = useState<string | null>(null);
  const [detail, setDetail] = useState("");
  const [result, setResult] = useState<{ tone: "green" | "blue"; text: string } | null>(null);

  if (!business) return null;
  const b = business;
  const status = businessStatus(b);
  const checks = profileChecks(b);
  const photos = [b.image, ...(b.venue_images ?? []), ...(b.portfolio_images ?? [])].filter(Boolean).slice(0, 8) as string[];
  const fullReason = [reason, detail.trim()].filter(Boolean).join(". ");
  const reasonOk = !!reason && fullReason.length <= 500;

  const approve = () =>
    decide.mutate(
      { id: b._id, action: "approve" },
      {
        onSuccess: () => {
          toast.success(`${b.business_name} is live`);
          setResult({ tone: "green", text: "Approved. The business is live in the marketplace." });
        },
        onError: (e) => toast.error(e.message || "Couldn’t approve this business"),
      },
    );

  const reject = () =>
    decide.mutate(
      { id: b._id, action: "reject", reason: fullReason },
      {
        onSuccess: () => {
          toast.success(`${b.business_name} was rejected`);
          setResult({ tone: "blue", text: `Rejected: ${fullReason}. The owner can fix it and apply again.` });
          setMode("main");
        },
        onError: (e) => toast.error(e.message || "Couldn’t reject this business"),
      },
    );

  const footer = result ? (
    <Btn variant="primary" onClick={onClose}>
      Done
    </Btn>
  ) : mode === "reject" ? (
    <>
      <Btn onClick={() => setMode("main")}>Cancel</Btn>
      <Btn variant="primary" onClick={reject} disabled={!reasonOk} loading={decide.isPending}>
        Reject application
      </Btn>
    </>
  ) : (
    <>
      {status !== "rejected" ? <Btn onClick={() => setMode("reject")}>Reject</Btn> : null}
      <Btn disabled title="Needs backend: there is no request-info action yet">
        Request info
      </Btn>
      {status !== "live" ? (
        <Btn variant="primary" onClick={approve} loading={decide.isPending}>
          Approve &amp; go live
        </Btn>
      ) : null}
    </>
  );

  return (
    <Drawer
      open
      onClose={onClose}
      title={b.business_name || "Business"}
      avatar={<Avatar name={b.business_name} src={b.image} square dark size={52} />}
      subtitle={
        <>
          <span>
            {[businessCategory(b), b.location || businessCity(b), b.booking_model === "listed" ? "List only" : "Takes bookings"]
              .filter((x) => x && x !== "—")
              .join(" · ")}
          </span>
          <span>
            {[b.name ? `Owner ${b.name}` : null, b.email, `submitted ${ago(submittedAt(b))}`].filter(Boolean).join(" · ")}
          </span>
        </>
      }
      footer={footer}>
      {result ? <Notice tone={result.tone}>{result.text}</Notice> : null}
      {!result && status === "rejected" && b.verification?.rejection_reason ? (
        <Notice>Rejected {ago(b.verification.reviewed_at)}: {b.verification.rejection_reason}</Notice>
      ) : null}
      {!result && status === "live" ? (
        <Notice tone="green">Approved {b.went_live_at ? ago(b.went_live_at) : ""}. This business is live.</Notice>
      ) : null}

      {mode === "reject" && !result ? (
        <div className="flex flex-col gap-3 rounded-[14px] border border-wha-line bg-[#F7F9FE] p-4">
          <span className="text-sm font-bold">Reason for rejecting</span>
          <ChoiceChips label="Reason" options={REJECT_REASONS} value={reason} onChange={setReason} />
          <label className="flex flex-col gap-1.5">
            <span className="text-[13px] font-semibold text-wha-ink-2">Anything to add for the owner (optional)</span>
            <textarea
              rows={3}
              value={detail}
              onChange={(e) => setDetail(e.target.value)}
              className={cn(inputCls, "resize-none")}
              placeholder="e.g. Please upload a photo of your shopfront"
            />
          </label>
          <span className={cn("text-xs", fullReason.length > 500 ? "font-semibold text-[#B42318]" : "text-wha-muted")}>
            The owner sees this reason and can fix the issue and apply again. {fullReason.length}/500
          </span>
        </div>
      ) : null}

      <SectionLabel>What they filled in</SectionLabel>
      <div className="flex flex-col gap-2">
        {checks.map((c) => (
          <div key={c.key} className="flex items-start gap-3 rounded-xl border border-[#EDF0F6] px-3.5 py-3">
            <span
              aria-hidden="true"
              className={cn(
                "flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full text-xs font-bold",
                c.ok ? "bg-[#E7F6EE] text-[#1C7A45]" : "bg-[#F1F4F9] text-wha-muted",
              )}>
              {c.ok ? "✓" : "–"}
            </span>
            <span className="flex flex-1 flex-col gap-0.5">
              <span className="text-sm font-semibold">{c.label}</span>
              <span className="text-[13px] leading-[19px] text-wha-muted">{c.detail}</span>
            </span>
            <span className={cn("text-xs font-bold", c.ok ? "text-[#1C7A45]" : "text-wha-muted")}>
              {c.ok ? "Provided" : "Missing"}
            </span>
          </div>
        ))}
      </div>

      <SectionLabel>Listing preview</SectionLabel>
      {photos.length ? (
        <div className="grid grid-cols-4 gap-2">
          {photos.map((src, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={src + i}
              src={src}
              alt={`${b.business_name} photo ${i + 1}`}
              className="aspect-square w-full rounded-[10px] bg-wha-ice object-cover"
            />
          ))}
        </div>
      ) : (
        <span className="text-sm text-wha-muted">No photos yet.</span>
      )}
      <p className="m-0 text-sm leading-[21px] text-wha-ink-2">{b.about?.trim() || "No description yet."}</p>
      {b.website || b.instagram ? (
        <p className="m-0 text-[13px] text-wha-muted">
          {[b.website, b.instagram ? `Instagram ${b.instagram}` : null].filter(Boolean).join(" · ")}
        </p>
      ) : null}

      <NeedsBackend>
        Automatic ABN and ID checks, a risk score, internal notes and “Request info” are in the design but have no backend yet.
      </NeedsBackend>
    </Drawer>
  );
}

export default function VerificationQueue() {
  const { list, isPending, isError, refetch } = useAdminBusinesses();
  const [tab, setTab] = useState<Tab>("in_review");
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  const byStatus = useMemo(() => {
    const m: Record<BusinessStatus, AdminBusiness[]> = { draft: [], in_review: [], live: [], rejected: [], closed: [] };
    for (const b of list) m[businessStatus(b)].push(b);
    // Oldest first in the queue; newest decisions first elsewhere.
    m.in_review.sort((a, b) => +new Date(submittedAt(a) ?? 0) - +new Date(submittedAt(b) ?? 0));
    for (const k of ["live", "rejected"] as const)
      m[k].sort(
        (a, b) =>
          +new Date(b.verification?.reviewed_at ?? b.went_live_at ?? b.updatedAt ?? 0) -
          +new Date(a.verification?.reviewed_at ?? a.went_live_at ?? a.updatedAt ?? 0),
      );
    return m;
  }, [list]);

  const term = q.trim().toLowerCase();
  const rows = byStatus[tab].filter(
    (b) =>
      !term ||
      [b.business_name, b.name, b.email, b.city, b.city_name].some((v) => v?.toLowerCase().includes(term)),
  );
  const oldest = byStatus.in_review[0];
  const open = list.find((b) => b._id === openId) ?? null;

  return (
    <>
      <PageHeader title="Business verification" sub="Check new businesses before they go live in the marketplace" />

      <div className="flex flex-wrap items-center gap-3">
        <FilterTabs
          label="Verification status"
          tabs={TABS.map((t) => ({ ...t, count: byStatus[t.key].length }))}
          value={tab}
          onChange={setTab}
        />
        <span className="flex-1" />
        {oldest ? (
          <span className="text-[13px] text-wha-muted">
            Target: review within 24 hours · oldest waiting {ago(submittedAt(oldest)).replace(" ago", "")}
          </span>
        ) : null}
        <SearchField value={q} onChange={setQ} label="Search name, owner or email" />
      </div>

      <TableCard label="Applications">
        {isPending ? (
          <LoadingState label="Loading applications" />
        ) : isError ? (
          <ErrorState onRetry={() => refetch()} what="the applications" />
        ) : (
          <>
            <Table>
              <THead>
                <Th first>Business</Th>
                <Th>Category</Th>
                <Th>City</Th>
                <Th>Filled in</Th>
                <Th>{tab === "in_review" || tab === "draft" ? "Submitted" : "Decided"}</Th>
                {tab === "rejected" ? <Th>Reason</Th> : null}
                <Th>
                  <span className="sr-only">Actions</span>
                </Th>
              </THead>
              <tbody>
                {rows.map((b) => (
                  <Tr key={b._id}>
                    <Td first>
                      <WhoCell name={b.business_name || "Unnamed business"} sub={b.name || b.email} src={b.image} square />
                    </Td>
                    <Td>{businessCategory(b)}</Td>
                    <Td>{businessCity(b)}</Td>
                    <Td>
                      <ChecksRow checks={profileChecks(b)} />
                    </Td>
                    <Td className="text-wha-ink-2">
                      {tab === "in_review" || tab === "draft"
                        ? ago(submittedAt(b))
                        : shortDate(b.verification?.reviewed_at ?? b.went_live_at)}
                    </Td>
                    {tab === "rejected" ? (
                      <Td className="max-w-[260px] truncate text-wha-ink-2">{b.verification?.rejection_reason || "—"}</Td>
                    ) : null}
                    <Td last right>
                      <Btn size="sm" onClick={() => setOpenId(b._id)} aria-label={`Review ${b.business_name}`}>
                        {tab === "in_review" ? "Review" : "Open"}
                      </Btn>
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
            {rows.length === 0 ? (
              <EmptyState>{term ? "No businesses match your search." : tab === "in_review" ? "Nothing waiting. Nice work." : "Nothing here."}</EmptyState>
            ) : null}
          </>
        )}
      </TableCard>

      <ReviewDrawer key={openId ?? "none"} business={open} onClose={() => setOpenId(null)} />
    </>
  );
}
