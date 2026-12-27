"use client";

import React, { useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ExternalLink, Trash2 } from "lucide-react";
import {
  useBlockBusinessOrUser,
  useDeleteBusinessOrUser,
  useSponsorBusiness,
} from "@/services/super-admin.service";
import { DeleteConfirmDialog } from "@/components/ui/DynamicDeleteButton";
import { BUSINESSES_KEY, useBusinessDecision } from "../console/api";
import { Drawer } from "../console/Drawer";
import {
  STATUS_LABEL,
  businessCategory,
  businessCity,
  businessStatus,
  monthYear,
  shortDate,
} from "../console/format";
import type { AdminBusiness, BusinessStatus } from "../console/types";
import {
  Avatar,
  Btn,
  EmptyState,
  KV,
  NeedsBackend,
  Pill,
  SectionLabel,
  StatBox,
  Table,
  Td,
  Th,
  THead,
  Tr,
  WhoCell,
  focusRing,
  type Tone,
} from "../console/ui";
import { cn } from "@/lib/utils";

export const STATUS_TONE: Record<BusinessStatus, Tone> = {
  live: "green",
  in_review: "amber",
  draft: "grey",
  rejected: "navy",
  closed: "grey",
};

export function BusinessStatusPill({ b }: { b: AdminBusiness }) {
  if (b.isblocked) return <Pill tone="navy">Blocked</Pill>;
  const s = businessStatus(b);
  return <Pill tone={STATUS_TONE[s]}>{STATUS_LABEL[s]}</Pill>;
}

const plan = (b: AdminBusiness) => (b.booking_model === "listed" ? "List only" : "Takes bookings");
const rating = (b: AdminBusiness) =>
  b.rating_avg != null ? `★ ${b.rating_avg.toFixed(1)}` : "—";

/** Hooks for the admin actions on a business, shared by the table and the drawer. */
function useBusinessActions() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: BUSINESSES_KEY });
  const { mutate: blockBusiness, isPending: blocking } = useBlockBusinessOrUser();
  const { mutate: sponsorBusiness, isPending: sponsoring } = useSponsorBusiness();
  const { mutate: deleteBusiness, isPending: deleting } = useDeleteBusinessOrUser();
  const decide = useBusinessDecision();

  return {
    blocking,
    sponsoring,
    deleting,
    verifying: decide.isPending,
    setVerified: (b: AdminBusiness, verified: boolean) =>
      decide.mutate(
        { id: b._id, verified },
        {
          onSuccess: () => toast.success(verified ? "Verified. The business is live." : "Moved back to review"),
          onError: () => toast.error("Failed to update verification"),
        },
      ),
    toggleBlock: (b: AdminBusiness) =>
      blockBusiness(
        { id: b._id, isblocked: !b.isblocked },
        {
          onSuccess: () => {
            toast.success(b.isblocked ? "Business unblocked" : "Business blocked");
            refresh();
          },
          onError: () => toast.error("Action failed"),
        },
      ),
    toggleSponsor: (b: AdminBusiness) =>
      sponsorBusiness(
        { id: b._id, sponser: !b.isSponsor },
        {
          onSuccess: () => {
            toast.success(b.isSponsor ? "Sponsorship removed" : "Business is sponsored");
            refresh();
          },
          onError: () => toast.error("Action failed"),
        },
      ),
    remove: (b: AdminBusiness, after?: () => void) =>
      deleteBusiness(
        { id: b._id },
        {
          onSuccess: () => {
            toast.success("Business deleted successfully");
            refresh();
            after?.();
          },
          onError: () => toast.error("Failed to delete business"),
        },
      ),
  };
}

function Tool({
  main,
  sub,
  onClick,
  disabled,
}: {
  main: string;
  sub: string;
  onClick?: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "flex items-center gap-3 rounded-xl border border-[#EDF0F6] bg-white p-3 text-left text-wha-navy transition-colors hover:bg-[#F7F9FE] disabled:cursor-not-allowed disabled:opacity-60",
        focusRing,
      )}>
      <span className="flex flex-1 flex-col gap-0.5">
        <span className="text-sm font-semibold">{main}</span>
        <span className="text-xs text-wha-muted">{sub}</span>
      </span>
    </button>
  );
}

export function BusinessDrawer({
  business,
  onClose,
}: {
  business: AdminBusiness | null;
  onClose: () => void;
}) {
  const actions = useBusinessActions();
  if (!business) return null;
  const b = business;
  const status = businessStatus(b);
  const live = status === "live";
  const publicHref = `/businesses/${b.slug || b._id}`;

  return (
    <Drawer
      open
      onClose={onClose}
      title={b.business_name || "Business"}
      badge={<BusinessStatusPill b={b} />}
      avatar={<Avatar name={b.business_name} src={b.image} square dark size={52} />}
      subtitle={
        <>
          <span>{[businessCategory(b), b.location || businessCity(b), plan(b)].filter((x) => x && x !== "—").join(" · ")}</span>
          <span>
            {[b.name ? `Owner ${b.name}` : null, b.email, b.createdAt ? `on WHA since ${monthYear(b.createdAt)}` : null]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </>
      }
      footer={
        <>
          <Btn onClick={() => actions.toggleBlock(b)} loading={actions.blocking}>
            {b.isblocked ? "Unblock" : "Block"}
          </Btn>
          <Btn variant="primary" onClick={onClose}>
            Done
          </Btn>
        </>
      }>
      {b.isblocked ? <div role="status" className="rounded-xl bg-wha-ice-2 px-3.5 py-3 text-sm font-semibold">This business is blocked.</div> : null}
      {status === "rejected" && b.verification?.rejection_reason ? (
        <div role="status" className="rounded-xl bg-wha-ice-2 px-3.5 py-3 text-sm font-semibold">
          Rejected: {b.verification.rejection_reason}
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <StatBox k="Rating" v={rating(b)} />
        <StatBox k="Reviews" v={b.review_count ?? 0} />
        <StatBox k="Status" v={STATUS_LABEL[status]} />
        <StatBox k="Sponsored" v={b.isSponsor ? "Yes" : "No"} />
      </div>

      <div className="flex flex-col gap-2">
        <SectionLabel>Account</SectionLabel>
        <KV k="Plan">{plan(b)}</KV>
        <KV k="Verified">
          {live ? `Yes${b.went_live_at ? ` · live since ${shortDate(b.went_live_at)}` : ""}` : "No"}
        </KV>
        <KV k="ABN">{b.abn_number || "—"}</KV>
        <KV k="Payouts">
          {b.booking_model === "listed"
            ? "Not needed"
            : b.payouts?.payouts_enabled
              ? "Stripe payouts enabled"
              : b.payouts?.details_submitted
                ? "Stripe details submitted, payouts not enabled yet"
                : "Not set up"}
        </KV>
        <KV k="Phone">{b.phone_number || "—"}</KV>
        <KV k="Email">{b.email || "—"}</KV>
        <KV k="Legacy account">{b.verification?.legacy ? "Yes (from before the 2026 sign-up)" : "No"}</KV>
      </div>

      <div className="flex flex-col gap-2">
        <SectionLabel>Admin tools</SectionLabel>
        {live ? (
          <Tool
            main="Move back to review"
            sub="Hides the business from the marketplace until it is approved again"
            onClick={() => actions.setVerified(b, false)}
            disabled={actions.verifying}
          />
        ) : (
          <Tool
            main="Verify and go live"
            sub="Shows the business in the marketplace"
            onClick={() => actions.setVerified(b, true)}
            disabled={actions.verifying}
          />
        )}
        <Tool
          main={b.isSponsor ? "Remove sponsorship" : "Make sponsored"}
          sub={b.isSponsor ? "Stops showing it as sponsored" : "Shows it as sponsored on the website"}
          onClick={() => actions.toggleSponsor(b)}
          disabled={actions.sponsoring}
        />
        <a
          href={publicHref}
          target="_blank"
          rel="noreferrer"
          className={cn(
            "flex items-center gap-3 rounded-xl border border-[#EDF0F6] bg-white p-3 text-left text-wha-navy transition-colors hover:bg-[#F7F9FE]",
            focusRing,
          )}>
          <span className="flex flex-1 flex-col gap-0.5">
            <span className="text-sm font-semibold">View public page</span>
            <span className="text-xs text-wha-muted">Opens in a new tab</span>
          </span>
          <ExternalLink aria-hidden="true" size={16} className="text-wha-muted" />
        </a>
        <DeleteConfirmDialog
          onConfirm={() => actions.remove(b, onClose)}
          text={b.business_name ?? ""}
          isPending={actions.deleting}
          header={
            <button
              type="button"
              className={cn(
                "flex items-center gap-3 rounded-xl border border-[#F3D3D0] bg-white p-3 text-left text-[#B42318] transition-colors hover:bg-[#FEF3F2]",
                focusRing,
              )}>
              <Trash2 aria-hidden="true" size={16} />
              <span className="flex flex-1 flex-col gap-0.5">
                <span className="text-sm font-semibold">Delete business</span>
                <span className="text-xs">Removes the business, its events and deals. Can’t be undone.</span>
              </span>
            </button>
          }
        />
      </div>

      <NeedsBackend>
        Bookings and gross value for the last 30 days, refund rate, “View as business”, password reset, changing the WHA fee and
        holding payouts are in the design but have no backend yet.
      </NeedsBackend>
    </Drawer>
  );
}

const BusinessTable = ({
  data,
  onOpen,
}: {
  data: AdminBusiness[];
  onOpen: (id: string) => void;
}) => {
  // ?highlight=<business id> (from a super-admin notification): show that row.
  const highlight = useSearchParams().get("highlight");
  const hasRow = !!highlight && data.some((b) => String(b._id) === highlight);
  const scrolledTo = useRef<string | null>(null);
  useEffect(() => {
    if (!highlight || !hasRow || scrolledTo.current === highlight) return;
    scrolledTo.current = highlight;
    document.getElementById(`business-row-${highlight}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [highlight, hasRow]);
  const actions = useBusinessActions();

  return (
    <>
      <Table>
        <THead>
          <Th first>Business</Th>
          <Th>Category</Th>
          <Th>City</Th>
          <Th>Plan</Th>
          <Th right>Rating</Th>
          <Th>Status</Th>
          <Th>
            <span className="sr-only">Actions</span>
          </Th>
        </THead>
        <tbody>
          {data.map((item) => (
            <Tr
              key={item._id}
              id={`business-row-${item._id}`}
              className={cn(
                item.isblocked && "opacity-80",
                highlight === String(item._id) && "bg-amber-50 ring-2 ring-inset ring-amber-400",
              )}>
              <Td first>
                <WhoCell
                  name={item.business_name || "Unnamed business"}
                  sub={[item.name, item.isSponsor ? "Sponsored" : null].filter(Boolean).join(" · ") || item.email}
                  src={item.image}
                  square
                />
              </Td>
              <Td>{businessCategory(item)}</Td>
              <Td>{businessCity(item)}</Td>
              <Td>{plan(item)}</Td>
              <Td right>{rating(item)}</Td>
              <Td>
                <BusinessStatusPill b={item} />
              </Td>
              <Td last right>
                <span className="flex justify-end gap-2">
                  <Btn
                    size="sm"
                    variant="ghost"
                    onClick={() => actions.toggleSponsor(item)}
                    aria-label={`${item.isSponsor ? "Remove sponsorship from" : "Sponsor"} ${item.business_name}`}>
                    {item.isSponsor ? "Unsponsor" : "Sponsor"}
                  </Btn>
                  <Btn size="sm" onClick={() => onOpen(item._id)} aria-label={`Open ${item.business_name}`}>
                    Open
                  </Btn>
                </span>
              </Td>
            </Tr>
          ))}
        </tbody>
      </Table>
      {data.length === 0 ? <EmptyState>No businesses here.</EmptyState> : null}
    </>
  );
};

export default BusinessTable;
