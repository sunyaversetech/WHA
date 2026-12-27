"use client";

import React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ExternalLink, Trash2 } from "lucide-react";
import { useSuperAdminDeleteDeal } from "@/services/super-admin.service";
import { DeleteConfirmDialog } from "@/components/ui/DynamicDeleteButton";
import { DealsGetValues } from "@/services/deal.service";
import { DEALS_KEY } from "../console/api";
import { shortDate } from "../console/format";
import { EmptyState, Pill, Table, Td, Th, THead, Tr, WhoCell, focusRing } from "../console/ui";
import { cn } from "@/lib/utils";

export type DealState = "active" | "expired" | "full";

export function dealState(deal: DealsGetValues, now: number): DealState {
  if (deal.valid_till && new Date(deal.valid_till).getTime() < now) return "expired";
  if (deal.max_redemptions > 0 && deal.current_redemptions >= deal.max_redemptions) return "full";
  return "active";
}

const DealsTable = ({ data, now }: { data: DealsGetValues[]; now: number }) => {
  const { mutate, isPending } = useSuperAdminDeleteDeal();
  const queryClient = useQueryClient();

  const handleDeleteDeal = (id: string) => {
    mutate(
      { id },
      {
        onSuccess: () => {
          toast.success("Deal removed successfully");
          queryClient.invalidateQueries({ queryKey: DEALS_KEY });
        },
        onError: () => {
          toast.error("Failed to remove deal");
        },
      },
    );
  };

  return (
    <>
      <Table>
        <THead>
          <Th first>Deal</Th>
          <Th>Business</Th>
          <Th right>Discount</Th>
          <Th>Valid till</Th>
          <Th>Redeemed</Th>
          <Th>For</Th>
          <Th>Status</Th>
          <Th>
            <span className="sr-only">Actions</span>
          </Th>
        </THead>
        <tbody>
          {data.map((deal) => {
            const max = deal.max_redemptions || 0;
            const used = deal.current_redemptions || 0;
            const pct = max ? Math.min(100, Math.round((used / max) * 100)) : 0;
            const st = dealState(deal, now);
            return (
              <Tr key={deal._id}>
                <Td first>
                  <WhoCell name={deal.title} sub={deal.deal_code || deal.description} src={deal.image} square />
                </Td>
                <Td>{deal.user?.business_name || "—"}</Td>
                <Td right>{deal.discount_percentage ? `${deal.discount_percentage}%` : "—"}</Td>
                <Td>{deal.valid_till ? shortDate(deal.valid_till) : "No end"}</Td>
                <Td>
                  <span className="flex min-w-[140px] flex-col gap-1">
                    <span className="text-xs text-wha-ink-2">
                      {used} of {max || "∞"}
                    </span>
                    <span
                      role="progressbar"
                      aria-label={`${deal.title}: ${used} of ${max || "unlimited"} redeemed`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={pct}
                      className="h-1.5 w-full overflow-hidden rounded-full bg-[#EDF2FA]">
                      <span className="block h-full rounded-full bg-wha-blue" style={{ width: `${pct}%` }} />
                    </span>
                  </span>
                </Td>
                <Td className="capitalize">{deal.deals_for || "—"}</Td>
                <Td>
                  {st === "active" ? (
                    <Pill tone="green">Active</Pill>
                  ) : st === "full" ? (
                    <Pill tone="amber">Fully redeemed</Pill>
                  ) : (
                    <Pill tone="grey">Ended</Pill>
                  )}
                </Td>
                <Td last right>
                  <span className="flex items-center justify-end gap-2">
                    <a
                      href={`/deals/${deal.slug || deal._id}`}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`View ${deal.title} (opens in a new tab)`}
                      className={cn(
                        "flex h-[34px] w-[34px] items-center justify-center rounded-full bg-[#F2F5FA] text-wha-navy hover:bg-wha-ice",
                        focusRing,
                      )}>
                      <ExternalLink aria-hidden="true" size={15} />
                    </a>
                    <DeleteConfirmDialog
                      text={deal.title}
                      isPending={isPending}
                      onConfirm={() => handleDeleteDeal(deal._id)}
                      header={
                        <button
                          type="button"
                          aria-label={`Delete ${deal.title}`}
                          className={cn(
                            "flex h-[34px] w-[34px] items-center justify-center rounded-full bg-[#FEF3F2] text-[#B42318] hover:bg-[#FEE4E2]",
                            focusRing,
                          )}>
                          <Trash2 aria-hidden="true" size={15} />
                        </button>
                      }
                    />
                  </span>
                </Td>
              </Tr>
            );
          })}
        </tbody>
      </Table>
      {data.length === 0 ? <EmptyState>No deals here.</EmptyState> : null}
    </>
  );
};

export default DealsTable;
